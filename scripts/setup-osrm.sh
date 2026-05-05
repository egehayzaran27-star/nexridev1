#!/bin/bash

# Hata durumunda dur
set -e

DATA_DIR="./osrm_data"
MAP_FILE="$DATA_DIR/turkey.osm.pbf"
OSRM_IMAGE="osrm/osrm-backend"

# Klasörü oluştur
mkdir -p $DATA_DIR

echo "📍 Türkiye haritası indiriliyor (Bu işlem internet hızına bağlı olarak 5-10 dk sürebilir)..."
curl -L https://download.geofabrik.de/europe/turkey-latest.osm.pbf -o $MAP_FILE

echo "🏗️ OSRM Verisi İşleniyor (Extract)..."
docker run -t -v "$(pwd)/$DATA_DIR:/data" $OSRM_IMAGE osrm-extract -p /usr/local/share/osrm/profiles/car.lua /data/turkey.osm.pbf

echo "🏗️ OSRM Verisi İşleniyor (Partition)..."
docker run -t -v "$(pwd)/$DATA_DIR:/data" $OSRM_IMAGE osrm-partition /data/turkey.osrm

echo "🏗️ OSRM Verisi İşleniyor (Customize)..."
docker run -t -v "$(pwd)/$DATA_DIR:/data" $OSRM_IMAGE osrm-customize /data/turkey.osrm

echo "✅ İşlem tamamlandı! 'docker compose up -d osrm' komutu ile servisi başlatabilirsin."
