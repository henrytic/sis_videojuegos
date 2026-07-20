export function authErrorMessage(code?: string) {
  switch (code) {
    case "email_not_confirmed": return "Confirma tu correo antes de iniciar sesión. Revisa también la carpeta de spam.";
    case "invalid_credentials": return "El correo o la contraseña no son correctos.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit": return "Demasiados intentos. Espera unos minutos antes de volver a probar.";
    case "account_inactive": return "La cuenta no está disponible. Contacta al administrador.";
    default: return "No pudimos iniciar sesión. Verifica tus datos e inténtalo nuevamente.";
  }
}
