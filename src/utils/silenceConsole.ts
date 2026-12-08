// En builds de producción se silencian los registros de depuración (console.log/info/debug): pueden exponer
// datos del usuario en los logs del dispositivo y ralentizan el hilo de JS. warn/error se mantienen.
if (!__DEV__) {
  const noop = () => {};
  console.log = noop;
  console.info = noop;
  console.debug = noop;
}

export {};
