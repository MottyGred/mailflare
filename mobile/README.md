# ADesign Mail para Android e iOS

La app abre `https://mail.adesign.do` dentro de una ventana nativa
([Capacitor](https://capacitorjs.com)), así que tiene todas las funciones de la
web desde el primer día y se actualiza sola cada vez que se despliega la web.
Lo que pone la parte nativa:

- Icono, nombre y pantalla de inicio de ADesign Mail (`npm run icons` los vuelve a dibujar desde `public/brand/app-icon.svg`).
- Notificaciones de correo nuevo: Android por Firebase Cloud Messaging, iOS por APNs.
- Descargas de adjuntos y exportaciones a la carpeta Descargas del teléfono.
- Enlaces a `mail.adesign.do` que se abren en la app (App Links) y enlaces externos que se abren en el navegador.
- Una pantalla propia cuando no hay conexión (`www/offline.html`).

Paquete / bundle id: `com.adesign.mail`.

## Compilar Android

GitHub Actions (`.github/workflows/mobile-android.yml`) compila en cada push que
toque `mobile/` o desde **Actions → App Android → Run workflow**. El APK y el
AAB quedan como artefacto descargable de la ejecución.

En una computadora con Android Studio:

```bash
cd mobile
npm ci
npx cap sync android
npx cap open android   # o: cd android && ./gradlew assembleDebug
```

Capacitor 9 pide Node 24 o más nuevo y Java 21.

## Notificaciones (Android)

1. En [Firebase](https://console.firebase.google.com) crea un proyecto y una app Android con el paquete `com.adesign.mail`.
2. Descarga `google-services.json` y guárdalo como secreto `GOOGLE_SERVICES_JSON` del repositorio (o cópialo en `android/app/` para compilar a mano; está en `.gitignore`).
3. En Firebase → Configuración → Cuentas de servicio, genera una clave privada (JSON) y guárdala completa como secreto `FCM_SERVICE_ACCOUNT` del Worker (`wrangler secret put FCM_SERVICE_ACCOUNT`).

El servidor registra cada teléfono con `PUT /api/mobile/app-push` (sesión de la
web) y le crea una clave de dispositivo que aparece en **Ajustes → Seguridad**;
revocarla o cerrar sesión en la app detiene las notificaciones.

## Firma y Google Play

Para la versión firmada (APK y AAB para Play), añade al repositorio los secretos
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y
`ANDROID_KEY_PASSWORD`. Guarda el keystore en un lugar seguro: sin él no se
pueden publicar actualizaciones.

Para que los enlaces de `mail.adesign.do` abran la app sin preguntar, pon la
huella SHA-256 del certificado de firma (Play Console → Integridad de la app)
en la variable `ANDROID_APP_CERT_SHA256` del Worker; el servidor la publica en
`/.well-known/assetlinks.json`.

## iOS

El proyecto está en `ios/` y se abre en Xcode en una Mac (`npx cap open ios`).
Falta: cuenta de Apple Developer, activar Push Notifications en el target, y
los secretos `APNS_KEY_ID`, `APNS_TEAM_ID` y `APNS_PRIVATE_KEY` en el Worker.
