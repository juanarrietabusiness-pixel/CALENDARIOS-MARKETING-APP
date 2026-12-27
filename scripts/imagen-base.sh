#!/usr/bin/env bash
# Baja la imagen base del Container ANTES de construir, con reintentos y un espejo de respaldo. ECR público corta las
# descargas anónimas por IP (429 «Data limit exceeded», visto el 2026-12-27) y los servidores de GitHub comparten IP: sin
# esto, un despliegue bueno se caía por algo ajeno. `docker build` (y `wrangler deploy`) usan la que ya esté bajada.
set -u
base=$(sed -n 's/^FROM \([^ ]*\).*/\1/p' container/Dockerfile | head -1)
espejo="mirror.gcr.io/library/${base##*/library/}"
for intento in 1 2 3; do
  docker pull "$base" && exit 0
  if docker pull "$espejo"; then
    docker tag "$espejo" "$base" && echo "Imagen base desde el espejo: $espejo" && exit 0
  fi
  echo "Intento $intento sin imagen base; se espera un poco." && sleep $((intento * 20))
done
echo "No se pudo bajar la imagen base ($base) ni de su espejo ($espejo)." >&2
exit 1
