// Node-only CLI, telemetry and HTTP clients are not used in the Worker.
module.exports = new Proxy(
  function unavailable() {
    throw Error("Unavailable in Workers");
  },
  {
    get(_, k) {
      if (k === "isMainThread") return true;
      return undefined;
    },
  },
);
