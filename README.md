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

El build genera el manifest, los iconos y el service worker (`dist/sw.js`) mediante `vite-plugin-pwa`. Para probar la instalación PWA usa `npm run preview` (o sirve `dist` por HTTPS). En escritorio (Chrome/Edge) el botón **Instalar app** de la barra lateral solo aparece cuando el navegador ofrece la instalación nativa; en móvil hay además un botón de descarga en la cabecera que muestra una guía si el navegador no ofrece el diálogo nativo.

## Despliegue en GitHub Pages

El repositorio incluye el workflow `.github/workflows/deploy.yml`: cada push a `main` compila el proyecto con `BASE_PATH=/flipusd/` y lo publica en GitHub Pages.

1. En GitHub, entra a **Settings → Pages**.
2. En **Build and deployment → Source**, elige **GitHub Actions**.
3. Haz push a `main` (o ejecuta el workflow manualmente desde **Actions → Deploy to GitHub Pages → Run workflow**).
4. La web queda en `https://<usuario>.github.io/flipusd/`.

La PWA también queda instalable desde esa URL HTTPS.

## Scripts

- `npm run dev`: servidor de desarrollo.
- `npm run build`: build de producción con PWA.
- `npm run preview`: sirve el build de producción.
- `npm run lint`: análisis estático con Oxlint.
