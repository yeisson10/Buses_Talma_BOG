# Buses Talma BOG

Planeación de buses para vuelos en posición remota, aeropuerto El Dorado (BOG): cuántos buses se necesitan a la vez en las próximas 4 horas, para llegadas y salidas.

- `lista_3_horas/traer_vuelos.js`: pide los vuelos y su posición. Solo lectura.
- `lista_3_horas/leer_fm.js`: lee en Amadeus FM los pasajeros reservados y aceptados. Solo consulta.
- `lista_3_horas/simultaneidad.js`: calcula los buses ocupados a la vez, por franja.
- `lista_3_horas/armar.js`: calcula los buses por vuelo (uno por cada 50 pasajeros) y arma la página.
- `.github/workflows/pasajeros_fm.yml`: hace todo cada 15 minutos. Si FM rechaza el ingreso, el horario se apaga.

Página: https://yeisson10.github.io/Buses_Talma_BOG/

Los usuarios y claves se guardan en los secretos del repositorio, nunca en los archivos.
