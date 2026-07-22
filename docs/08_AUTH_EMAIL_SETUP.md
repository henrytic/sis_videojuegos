# Registro y correo de confirmación

## Configuración obligatoria en Supabase

El envío de confirmaciones no se configura con `.env.local`. En Supabase Dashboard:

1. Abrir **Authentication → Emails → SMTP Settings**.
2. Activar un proveedor SMTP propio y completar host, puerto, usuario, contraseña,
   remitente y nombre del remitente.
3. Abrir **Authentication → URL Configuration**.
4. Usar `http://localhost:3000` como `Site URL` durante el desarrollo.
5. Agregar `http://localhost:3000/auth/callback` a `Redirect URLs`, además de la
   URL equivalente del despliegue.
6. Mantener activada la confirmación de correo.

El proveedor de prueba de Supabase solo entrega a direcciones autorizadas del equipo
y tiene límites muy bajos. No debe utilizarse como servicio de correo de la aplicación.

## Flujo implementado

- `POST /api/auth/register` valida los datos y consulta Auth desde el servidor.
- Si el correo ya existe, responde `email_in_use`; Supabase también mantiene su
  unicidad interna ante registros simultáneos.
- Un alta válida muestra un modal y redirige a `/login?registered=1` en cinco segundos.
- El login distingue una contraseña incorrecta de una cuenta aún no confirmada.
- El reenvío informa si falta SMTP o si se alcanzó el límite de correos.

La respuesta explícita para un correo existente permite enumerar cuentas. Es un
requisito funcional solicitado; antes de publicar el sistema conviene proteger el
registro con rate limiting y CAPTCHA.

## Prueba manual

1. Reiniciar `pnpm dev` después de configurar SMTP.
2. Registrar un correo nuevo y comprobar el modal.
3. Confirmar que la página redirige a login.
4. Abrir el mensaje y pulsar el enlace de confirmación.
5. Iniciar sesión y completar onboarding.
6. Intentar registrar el mismo correo y comprobar el mensaje de correo en uso.
