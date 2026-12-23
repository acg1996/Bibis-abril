# Bibis - Registro de Tomas para Abril

## Descripción
Aplicación web para que los padres de **Abril** lleven juntos su día a día: tomas, sueño, pañales, salud y citas.

## Características

- **Inicio**: próxima toma, botones rápidos, medicinas y citas de hoy, y todo lo apuntado cada día
- **Calendario**: citas médicas, vacunas, hitos y días en que ha estado mala
- **Salud**: enfermedades, medicinas, vacunas y crecimiento, con PDF para el pediatra
- **Más**: lista de la compra, hitos con foto, ficha de emergencia, reportes PDF y ajustes
- Avisos y alarmas en el móvil aunque la app esté cerrada, para uno mismo o para el otro padre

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
│   ├── public/reminder-worker.js   # Recibe los avisos
│   └── src/
│       ├── components/             # Formularios y piezas comunes
│       ├── screens/                # Inicio, Calendario, Salud y Más
│       ├── lib/                    # Datos, sesión, avisos y alarmas
│       └── utils/                  # Fechas y reportes PDF
├── migrations/                     # SQL de la base de datos
└── supabase/functions/avisos/      # Envía los avisos
```

## Ramas

- `main`: lo publicado. Cada subida despliega la web.
- `develop`: lo próximo que se publicará.
- `feature/...` y `fix/...`: cada cambio, creado desde `develop`.

## Puesta en marcha

Los pasos de Supabase y de cada móvil están en `PUBLICAR_LOGIN_Y_AVISOS.md`.

---

**Desarrollado con ❤️ para Abril**
