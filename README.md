# Bibis - Registro de Tomas para Abril

## Descripción
Aplicación web para que los padres de **Abril** lleven juntos su día a día: tomas, sueño, pañales, baños, salud y citas.

## Características

- **Inicio**: próxima toma, botones rápidos, medicinas y citas de hoy, y todo lo apuntado cada día. Se puede personalizar: mover, quitar y añadir widgets, y elegir los botones rápidos (se guarda en cada móvil, igual que los colores y el modo claro u oscuro de Más > Ajustes)
- **Cuándo podría pedir**: en Inicio, una hora aproximada aprendida de las tomas de los últimos 45 días (cuánto ha comido, pecho o biberón, hora del día y crecimiento). Es orientativa y no cambia la alarma
- **Calendario**: citas médicas, vacunas, hitos, baños y días en que ha estado mala. Con **Elegir qué se ve** se añaden cacas, pis, tomas, sueño, medicinas y demás, y un total bajo cada día (se guarda en cada móvil)
- **Salud**: enfermedades, medicinas, vacunas y crecimiento, con PDF para el pediatra
- **Más**: lista de la compra, hitos con foto, lista de ideas y álbum en PDF, ficha de emergencia, reportes PDF y ajustes
- Funciona sin conexión: lo apuntado se guarda en el móvil y se envía solo al volver la red
- Copia de seguridad en un archivo, con fotos, y restauración de lo que falte
- Percentiles de crecimiento de la OMS (niñas, de 0 a 24 meses), orientativos
- Avisos y alarmas en el móvil aunque la app esté cerrada, para uno mismo o para el otro padre
- App de Android con alarma de despertador, y alarma en el Reloj del iPhone mediante un atajo (Más > Ajustes)

## Tech Stack

- **Frontend**: React 19 + TypeScript + Vite
- **Estilos**: Tailwind CSS v4
- **Backend**: Supabase (base de datos, usuarios, fotos y avisos)
- **Iconos**: Lucide React

## Instalación

```bash
cd frontend
npm install
npm run dev
```

## Variables de entorno

Renombrar `.env.example` a `.env` y configurar:

```env
VITE_SUPABASE_URL=tu_url_supabase
VITE_SUPABASE_ANON_KEY=tu_anon_key
```

## Estructura del proyecto

```
Bibis-abril/
├── frontend/
│   ├── public/reminder-worker.js   # Recibe los avisos y guarda la app para abrirla sin conexión
│   └── src/
│       ├── components/             # Formularios y piezas comunes
│       ├── screens/                # Inicio, Calendario, Salud y Más
│       ├── lib/                    # Datos, sesión, cola sin conexión, copias, avisos y alarmas
│       └── utils/                  # Fechas y reportes PDF
├── android/                        # App de Android: enseña la web y añade la alarma
├── migrations/                     # SQL de la base de datos
└── supabase/functions/avisos/      # Envía los avisos
```

## Ramas

- `main`: lo publicado. Cada subida despliega la web.
- `develop`: lo próximo que se publicará.
- `feature/...` y `fix/...`: cada cambio, creado desde `develop`.

## Puesta en marcha

Los pasos de Supabase y de cada móvil están en `PUBLICAR_LOGIN_Y_AVISOS.md`. Después se ejecutan `migrations/copias_y_registro.sql`, `migrations/banos.sql` y `migrations/alarma_android.sql`.

## App de Android

Enseña la web publicada, así que se actualiza sola con cada publicación. Solo hay que volver a instalar el APK si cambia algo de `android/`.

GitHub la compila y la prueba en dos tabletas simuladas (`.github/workflows/android.yml`) con cada cambio en esa carpeta; el APK queda en el apartado **Artifacts**. Se firma con los secretos `BIBIS_KEYSTORE` (en base64) y `BIBIS_KEYSTORE_PASSWORD`; sin ellos usa una clave de pruebas, que cambia cada vez y obliga a desinstalar para actualizar.

Con la app cerrada, la tableta consulta cada 15 minutos la próxima alarma con una clave propia del dispositivo, que no da acceso a ningún otro dato.

---

**Desarrollado con ❤️ para Abril**
