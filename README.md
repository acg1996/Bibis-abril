# Bibis - Registro de Tomas para Abril

## Descripción
Aplicación web para registrar y visualizar las tomas de leche del bebé **Abril**. Incluye recordatorios por notificación push, historial de alimentaciones y generación de reportes.

## Características

- ✅ Registro de tomas rápidas y manuales
- ⏰ Alertas de próxima toma (sonido + notificación)
- 📊 Dashboard con estadísticas diarias
- 📱 Interfaz responsive (mobile-first)
- 🔄 Sincronización en tiempo real con Supabase

## Tech Stack

- **Frontend**: React 19 + TypeScript + Vite
- **Estilos**: Tailwind CSS v4
- **Backend**: Supabase (basa de datos + Auth)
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
│   ├── src/
│   │   ├── components/     # Componentes reutilizables
│   │   ├── lib/            # Configuración Supabase
│   │   ├── models/         # Interfaces y componentes de formularios
│   │   ├── utils/          # Utilidades helper
│   │   └── App.tsx         # Componente principal
├── .gitignore
├── README.md
└── package.json
```

## Uso del dashboard

### Avisos en iPhone

En Safari, abre la web, pulsa Compartir y elige Añadir a pantalla de inicio.
Abre Bibis desde su icono y pulsa la campana para solicitar permiso.
Los avisos actuales se comprueban mientras Bibis está abierta. iOS puede
suspender la aplicación al bloquear el teléfono. Para recibir avisos con
la aplicación cerrada hace falta un servicio de envío push en segundo plano.

1. **Registro**: Tab "Registrar" → añade tomas rápidas o manuales
2. **Monitorización**: Dashboard muestra última toma, próxima toma y total del día
3. **Reportes**: Tab "Reportes" → vista previa de reportes PDF
4. **Ajustes**: Configurar nombre del bebé e intervalo por defecto

## Mejoras futuras (TODO)

- [ ] Autenticación de usuarios múltiples (padres/tíos)
- [ ] Historial en la nube (no solo session storage)
- [ ] Exportar reportes a PDF con logotipo personalizado
- [ ] Configuración de alertas personalizadas
- [ ] Modo oscuro completo

---

**Desarrollado con ❤️ para Abril**
