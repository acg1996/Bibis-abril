-- Script para verificar y editar tomas en Supabase
-- Ejecuta este SQL desde: https://supabase.com/dashboard/project/_/sql/new

-- ============================================
-- PARTE 1: VERIFICAR TOMICS EXISTENTES
-- ============================================

SELECT 
    id,
    amount_ml,
    milk_type,
    COALESCE(notes, '') as notes_texto,
    created_at
FROM feedings 
ORDER BY created_at DESC
LIMIT 20;

-- ============================================
-- PARTE 2: EDICIÓN - Añadir marca "EDITADO" a algunas tomas
-- Ejecuta un query por vez (3-5 tomas)
-- ============================================

-- Edición 1: Toma más antigua (ID del resultado anterior, fila 1)
UPDATE feedings 
SET notes = COALESCE(notes || ' [EDITADO DEMO]', '[EDITADO DEMO]: Toma inicial')
WHERE id = 'AQUI_ID_TOMA_1' -- Reemplazar con ID real

-- Edición 2: Segunda toma más antigua  
UPDATE feedings 
SET notes = COALESCE(notes || ' [EDITADO DEMO]', '[EDITADO DEMO]: Segunda edición')
WHERE id = 'AQUI_ID_TOMA_2' -- Reemplazar con ID real

-- Edición 3: Tercera toma más antigua
UPDATE feedings 
SET notes = COALESCE(notes || ' [EDITADO DEMO]', '[EDITADO DEMO]: Tercera edición')
WHERE id = 'AQUI_ID_TOMA_3' -- Reemplazar con ID real

-- ============================================
-- PARTE 3: BORRADO - Eliminar algunas tomas (opcional)
-- Ejecuta un query por vez (1-2 tomas máximo)
-- ============================================

-- Borrado 1: Primera toma a borrar
DELETE FROM feedings 
WHERE id = 'AQUI_ID_BORRAR_1' -- Reemplazar con ID real

-- Borrado 2: Segunda toma a borrar  
DELETE FROM feedings 
WHERE id = 'AQUI_ID_BORRAR_2' -- Reemplazar con ID real

-- ============================================
-- PARTE 4: VERIFICAR CAMBIOS DESPUÉS DE EDITAR/BORRAR
-- ============================================

SELECT 
    COUNT(*) as total_tomas,
    SUM(amount_ml) as total_ml_hoy
FROM feedings;

