# FlipUSD

Conversor de divisas, listas de compras y tasas para Venezuela. Funciona como PWA: se puede instalar, abrir a pantalla completa y usar sin conexión.

## Desarrollo

```bash
npm install
npm run dev
```

## Producción

```bash
npm run build
npm run preview
```

El build genera el manifest, los iconos y el service worker (`dist/sw.js`) mediante `vite-plugin-pwa`. Para probar la instalación PWA usa `npm run preview` (o sirve `dist` por HTTPS): en el navegador aparece el botón **Instalar app** en la barra lateral en escritorio, o el botón de descarga en la cabecera móvil.

## Scripts

- `npm run dev`: servidor de desarrollo.
- `npm run build`: build de producción con PWA.
- `npm run preview`: sirve el build de producción.
- `npm run lint`: análisis estático con Oxlint.
