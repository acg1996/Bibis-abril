package app.bibis.abril;

import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Bibis Plus en Google Play. Aquí solo se compra: quien comprueba el pago con Google,
 * lo confirma y lo apunta es el servidor, al que la web envía el código de la compra.
 */
final class Purchases {
    /** Suscripción que hay que crear en Play Console, con un plan básico para cada pago. */
    private static final String PRODUCT = "bibis_plus", MONTH = "mensual", YEAR = "anual";

    private final MainActivity activity;
    private final BillingClient client;
    private final Set<String> unconfirmed = Collections.synchronizedSet(new LinkedHashSet<>());
    private volatile ProductDetails product;

    Purchases(MainActivity activity) {
        this.activity = activity;
        client = BillingClient.newBuilder(activity)
                .setListener(this::onPurchase)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (result.getResponseCode() != BillingResponseCode.OK) {
                    Log.w("Bibis", "Google Play no permite comprar: " + result.getDebugMessage());
                    return;
                }
                loadProduct();
                refresh();
            }

            @Override
            public void onBillingServiceDisconnected() {} // se vuelve a conectar sola
        });
    }

    private void loadProduct() {
        QueryProductDetailsParams.Product wanted = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(PRODUCT).setProductType(BillingClient.ProductType.SUBS).build();
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(List.of(wanted)).build(), (result, found) -> {
            if (result.getResponseCode() != BillingResponseCode.OK || found.getProductDetailsList().isEmpty()) {
                Log.w("Bibis", "Sin precios de Google Play: " + result.getDebugMessage());
                return;
            }
            product = found.getProductDetailsList().get(0);
            MainActivity.tellPage("bibis-precios");
        });
    }

    /** Busca compras que el servidor no conozca: pagos que tardaron en aceptarse o que se quedaron a medias. */
    void refresh() {
        if (!client.isReady()) return;
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(), (result, purchases) -> {
            if (result.getResponseCode() == BillingResponseCode.OK) add(purchases);
        });
    }

    private void add(List<Purchase> purchases) {
        boolean added = false;
        for (Purchase purchase : purchases) {
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED && !purchase.isAcknowledged()) {
                added |= unconfirmed.add(purchase.getPurchaseToken());
            }
        }
        if (added) MainActivity.tellPage("bibis-compra");
    }

    private void onPurchase(BillingResult result, List<Purchase> purchases) {
        switch (result.getResponseCode()) {
            case BillingResponseCode.OK:
                if (purchases != null) add(purchases);
                break;
            case BillingResponseCode.USER_CANCELED:
                break;
            case BillingResponseCode.ITEM_ALREADY_OWNED:
                refresh();
                break;
            default:
                failed(result);
        }
    }

    private void failed(BillingResult result) {
        Log.w("Bibis", "Compra no hecha: " + result.getDebugMessage());
        activity.toast(R.string.compra_error);
    }

    private ProductDetails.SubscriptionOfferDetails offer(String basePlan) {
        ProductDetails details = product;
        if (details == null || details.getSubscriptionOfferDetails() == null) return null;
        for (ProductDetails.SubscriptionOfferDetails offer : details.getSubscriptionOfferDetails()) {
            if (offer.getBasePlanId().equals(basePlan) && offer.getOfferId() == null) return offer;
        }
        return null;
    }

    /** Se llama desde el hilo principal. */
    void buy(String plan, String user) {
        ProductDetails details = product;
        ProductDetails.SubscriptionOfferDetails offer = offer(plan.equals("year") ? YEAR : MONTH);
        if (details == null || offer == null) {
            activity.toast(R.string.compra_error);
            return;
        }
        BillingResult result = client.launchBillingFlow(activity, BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(List.of(BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(details).setOfferToken(offer.getOfferToken()).build()))
                .setObfuscatedAccountId(user) // para que el servidor sepa de quién es la compra
                .build());
        if (result.getResponseCode() != BillingResponseCode.OK) failed(result);
    }

    String prices() throws JSONException {
        JSONObject prices = new JSONObject();
        for (String plan : new String[]{"month", "year"}) {
            ProductDetails.SubscriptionOfferDetails offer = offer(plan.equals("year") ? YEAR : MONTH);
            if (offer == null) continue;
            List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
            ProductDetails.PricingPhase price = phases.get(phases.size() - 1);
            prices.put(plan, new JSONObject().put("text", price.getFormattedPrice()).put("micros", price.getPriceAmountMicros()));
        }
        return prices.toString();
    }

    String unconfirmed() {
        synchronized (unconfirmed) {
            return new JSONArray(unconfirmed).toString();
        }
    }

    void confirmed(String token) {
        unconfirmed.remove(token);
    }

    void manage() {
        activity.launch(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/account/subscriptions?sku="
                + PRODUCT + "&package=" + activity.getPackageName())));
    }

    void close() {
        client.endConnection();
    }
}
