# exda

Built Excursion Dalmatia website for GitHub Pages (base path /exda/).

Publish: Settings > Pages > Deploy from a branch > gh-pages-claude > / (root).
Site: https://crobotsystems.github.io/exda/

Source: excursion-dalmatia-master plus source-changes.patch.
Build: PUBLIC_URL=/exda CI=false npm run build, then copy index.html to 404.html.
