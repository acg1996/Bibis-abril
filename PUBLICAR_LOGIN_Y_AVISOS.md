# Publicar la nueva versión de Bibis

Todo funciona con el plan gratuito de Supabase y GitHub Pages.
Los pasos 1 a 4 no afectan a la web publicada. El 5 y el 6 van seguidos.
Hasta terminar el paso 3, la versión local no deja entrar.

## 1. Crear los dos usuarios

En Supabase: **Authentication > Users > Add user > Create new user**, con **Auto Confirm User** marcado.

| Usuario | Email | Contraseña |
| --- | --- | --- |
| Albert | su correo real, que empieza por `albert` | `bibis-` seguido de la contraseña elegida |
| Naomi | su correo real, que empieza por `naomi` | `bibis-` seguido de la contraseña elegida |

El prefijo `bibis-` solo se escribe aquí, porque Supabase exige 6 caracteres. En la app se
escribe la contraseña sin prefijo.
Los correos no se escriben en ningún archivo del proyecto, porque el repositorio es público.

## 2. Subir la función que envía los avisos

En una terminal, desde la carpeta del proyecto:

```powershell
npx supabase login
```

```powershell
npx supabase functions deploy avisos --project-ref hqjntxhjygjhchexihqw --no-verify-jwt --use-api
```

## 3. Preparar la base de datos

En **SQL Editor**, ejecutar completos, uno a uno y en este orden:

1. `migrations/login_1_preparar.sql` (usuarios, alarmas y avisos)
2. `migrations/login_2_bebe.sql` (citas, salud, medicinas, pañales, sueño, vacunas, hitos y compra)

En uno o dos minutos se crean solas las claves de los avisos.
Una vez ejecutado el 2, el 1 ya no se puede repetir: daría un error y no cambiaría nada.

## 4. Probar en local

Abrir http://localhost:5173, entrar, ir a **Más > Ajustes > Activar avisos** y pulsar **Probar**.
Lo que se apunte aquí se guarda en los datos reales.

## 5. Publicar la web

Hacer commit y subir a `main`. Esperar a que termine el despliegue de GitHub Pages.

## 6. Cerrar el acceso sin contraseña

En **SQL Editor**, ejecutar completo `migrations/login_3_cerrar_acceso.sql`.
**Sin este paso los datos siguen siendo públicos**, aunque la web pida contraseña.

## 7. En cada móvil

1. En iPhone (iOS 16.4 o posterior): Safari > Compartir > Añadir a pantalla de inicio, y abrir desde el icono.
2. Entrar con el usuario de cada uno.
3. **Más > Ajustes > Activar avisos**, permitir las notificaciones y pulsar **Probar**.
4. Cambiar la contraseña en **Más > Ajustes** por una más larga.

## Cómo funcionan los avisos

- Al llegar la hora, los dos padres reciben una notificación, aunque Bibis esté cerrada.
- Quien tenga alarma recibe además una repetición cada minuto, hasta 5 avisos en total o hasta pararla.
- Con Bibis abierta, la alarma ocupa la pantalla y suena sin parar hasta pulsar **Parar alarma**.
- La alarma es para la próxima toma. Al registrar una toma nueva hay que volver a ponerla.
- Citas: aviso el día antes y 2 horas antes.
- Medicinas con aviso activado: cuando pasan las horas indicadas desde la última dosis.
- Vacunas: una semana antes y el mismo día, a las 9:00.
- Una web no puede sonar si el móvil está en silencio o en No molestar.

## Si no llegan

- **Edge Functions > avisos > Logs** en Supabase muestra los errores de envío.
- Este SQL muestra las últimas llamadas: `select status_code, content, created from net._http_response order by created desc limit 5;`
