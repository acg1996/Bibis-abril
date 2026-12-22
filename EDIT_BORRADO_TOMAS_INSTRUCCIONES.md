# Instrucciones: Edición y Borrado de Tomas

## Objetivo
Marcar visualmente algunas tomas como editadas/borradas antes de subir a GitHub para demostrar funcionalidades.

## Opción 1: Editar registros existentes (en Supabase)

### Via Supabase Dashboard:

1. Ve a [Supabase Dashboard](https://supabase.com/dashboard)
2. Selecciona tu proyecto
3. Navega a **Table Editor** → `feedings`

### Tomas para editar (mínimo 3-5):

| ID de la toma | Acción | Notas que añadir |
|---------------|--------|------------------|
| Cualquier toma existente (la más antigua) | ✅ Editar | "EDITADO: demostración de edición" |
| Otra toma cualquiera | ✅ Editar | "EDITADO: muestra actualización fecha" |
| Tercera toma | ✅ Editar | "EDITADO: cambio tipo leche" |

### Cómo editar en el dashboard de Supabase:

1. Haz clic en una fila (toma)
2. Cambia el campo `notes` añadiendo: `"EDITADO:"` al principio o después de cualquier texto existente
3. Guarda los cambios (Ctrl+S o icono de disco)

## Opción 2: Borrar registros específicos

### Tomas para borrar (mínimo 2-3):

1. En el mismo Table Editor (`feedings`)
2. Haz clic en `...` → **Delete** o selecciona y elimina
3. Confirma la eliminación

### Notas sobre borrado:
- Antes de borrar, asegúrate de que no sean datos críticos
- Máximo 3-5 tomas por borar para demostración
- Guarda cambios después de cada acción

## Opción 3: Editar vía SQL (más control)

```sql
-- Ejemplo: editar las 3 primeras tomas y borrar 2 últimas
UPDATE feedings 
SET notes = COALESCE(notes, '') || ' [EDITADO DEMO]'
WHERE created_at <= (
    SELECT date(created_at) - INTERVAL 1 DAY 
    FROM feedings 
    ORDER BY created_at DESC 
    LIMIT 3 OFFSET 0
);

-- Borrar algunas tomas específicas
DELETE FROM feedings 
WHERE id IN (
    -- Reemplaza con los IDs reales que quieras borrar
    -- Ej: 'uuid1', 'uuid2' 
);
```

## Verificación después de editar/borrar

### En el frontend (después de recargar):

✅ **Las tomas editadas mostrarán** en la lista del Dashboard:
- Las notas con "[EDITADO DEMO]" o similar visible
- Pueden aparecer resaltadas si implementaste lógica para detectarlo

✅ **Las tomas borradas:**
- Desaparecerán de la lista histórica
- No afectarán estadísticas totales (solo las que boraste)

## Commit después de editar/borrar

Una vez completadas las ediciones:

```bash
# 1. Revisar cambios en Supabase
cd ..\..\..\..\Bibis-abril
git status
git add .
git commit -m "feat: editar demostración tomas y borrar registros"
git push origin main
```

## Notas importantes ⚠️

- **No modificar** campos críticos como `id`, `amount_ml` (cantidad real)
- **Sí modificar** el campo `notes` para añadir marcas de edición
- **Máximo 5 tomas editadas** y **máximo 3 borradas**
- Asegúrate de que las modificaciones sean evidentes en la UI

## Archivo de registro de cambios

Se recomienda crear un archivo `CHANGELOG_EDITADO.md` con:

```markdown
# Registro de Ediciones - Bibí's Abril

## Fecha: 2026-12-XX

### Tomas Editadas (3):
- ID: xxxxx - Notas: "EDITADO: demostración..."
- ID: yyyyy - Notas: "EDITADO: actualización..."  
- ID: zzzzz - Notas: "EDITADO: cambio tipo..."

### Tomas Borradas (2):
- ID: aaaabbb - Razón: Demostración de borrado
- ID: cccddd - Razón: Demostración de historial

### Verificado en:
- [ ] Dashboard muestra tomas editadas
- [ ] Estadísticas totales actualizadas correctamente
- [ ] No hay errores al cargar datos
```

---
*Instrucciones generadas automáticamente para preparar proyecto para Git Pages*
