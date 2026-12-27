# Bibis comercial

Versión para cualquier familia: varios bebés, los padres que hagan falta en cada uno, plan gratis y Bibis Plus, en castellano, catalán e inglés. Vive en la rama `feature/version-comercial` y **no toca** la app ni la base de datos que usa la familia.

## Probarla

```bash
cd frontend
npm install
npm run demo
```

Se abre en http://localhost:5173 con una base de datos simulada en memoria: al cerrarla se pierde todo y no se conecta a Supabase.

| Cuenta | Contraseña | Qué enseña |
|---|---|---|
| `marta@demo.test`, `pau@demo.test` | `demo-bibis` | Familia con Bibis Plus |
| `gratis@demo.test` | `demo-bibis` | Plan gratis, para probar la compra |

Al crear una cuenta nueva, el código que llegaría por correo sale en la terminal.

## Planes

| | Gratis | Plus |
|---|---|---|
| Tomas, pecho, sueño, pañales, baños, vitamina D, citas | Sí | Sí |
| Padres y cuidadores por bebé | Sin límite | Sin límite |
| Avisos, sin conexión, copia de seguridad, ficha de emergencia | Sí | Sí |
| Bebés propios | 1 | Hasta 6 |
| Alarma, salud y percentiles, reportes PDF, hitos y álbum, personalizar, lista de la compra | | Sí |

Paga una persona y vale para toda la familia de sus bebés. Al terminar no se borra ni se esconde nada: solo se deja de poder añadir. La regla está en `frontend/src/lib/plan.ts` y, de verdad, en la base de datos.

## Qué falta para venderla

1. **Repositorio privado.** Este es público: cualquiera puede ver y copiar el código.
2. **Dominio y alojamiento.** GitHub Pages no admite un negocio de este tipo.
3. **Proyecto nuevo de Supabase**, en la Unión Europea, con `base_de_datos_propuesta.sql`. Nunca sobre el de Abril. Después:
   - activar `pg_cron` y `pg_net`, y programar los avisos;
   - desplegar `avisos` con el secreto `APP_URL`;
   - configurar un correo propio y que el mensaje de alta lleve el código;
   - compilar la web con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` de ese proyecto.
4. **Las tres funciones de pago** (abajo). Hoy solo existen simuladas en la demo.
5. **Google Play:** cuenta de desarrollador, suscripción `bibis_plus` con los planes básicos `mensual` y `anual`, y la prueba cerrada que exige a las cuentas personales nuevas. Hay que declarar los datos de salud, las alarmas exactas, la pantalla completa y el servicio en primer plano.
6. **Clave de firma propia** en los secretos `BIBIS_FAMILIAS_KEYSTORE` (base64, alias `bibis`) y `BIBIS_FAMILIAS_KEYSTORE_PASSWORD`. Sin ella el AAB se firma con una de pruebas y Google Play no lo acepta.
7. **Identificador de Android.** Ahora es `app.bibis.familias`; tras la primera subida no se puede cambiar.
8. **Textos legales.** `frontend/public/legal/` son borradores: los revisa un profesional, igual que el tratamiento de datos de salud de menores.
9. Comprobar que el nombre «Bibis» se puede registrar como marca.

## Funciones de pago

La app nunca decide si alguien ha pagado: lee `subscriptions`, que solo escribe el servidor.

| Función | Recibe | Hace | Devuelve |
|---|---|---|---|
| `pagar` | `{ plan: 'month' \| 'year', language }` | Crea el pago en Stripe para el usuario de la sesión | `{ url }` |
| `gestionar-pago` | `{ language }` | Abre el portal de Stripe | `{ url }` |
| `compra-google` | `{ token }` | Consulta la compra a Google, comprueba que su cuenta oculta es la del usuario, guarda la suscripción y la **confirma** (si no, Google la devuelve a los 3 días) | `{}` |

Hacen falta además dos entradas para renovaciones, impagos y cancelaciones: el webhook de Stripe (comprobando su firma) y las notificaciones de Google Play. Al volver de Stripe, la web espera `?pago=ok`.

## Límites conocidos

- En la web, con varios bebés, la alarma en pantalla es la del bebé que se está viendo; los avisos llegan de todos. En Android suena la más cercana de cualquiera.
- El botón de emergencias (112) solo sale en Europa.

## iOS (fase siguiente)

Se reutilizan la web, la base de datos y los planes. Hay que hacer la app para iPhone con su alarma, la compra con Apple y la función que la confirma.
