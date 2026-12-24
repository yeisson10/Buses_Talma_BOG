# Buses Talma BOG

Planeación de buses para vuelos en posición remota, aeropuerto El Dorado (BOG).

- `lector_fm/`: lee en Amadeus FM los pasajeros reservados y aceptados. Solo consulta.
- `.github/workflows/pasajeros_fm.yml`: ejecuta el lector desde **Actions → Pasajeros FM → Run workflow**.

El usuario y la clave de FM se guardan en los secretos del repositorio, nunca en los archivos.
