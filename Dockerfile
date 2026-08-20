# Image statique minimale pour Coolify (ou tout hôte Docker).
FROM nginx:1.27-alpine

# Config nginx (types MIME manifest + politique de cache PWA).
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Fichiers de l'app.
COPY index.html app.js manifest.webmanifest sw.js icon.svg \
     icon-180.png icon-192.png icon-512.png icon-maskable-512.png \
     /usr/share/nginx/html/

EXPOSE 80
