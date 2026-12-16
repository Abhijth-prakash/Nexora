const { once } = require("node:events");

function httpFixture() {
  let server;
  afterEach(async () => {
    if (server?.listening) await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
    server = undefined;
  });

  return async app => {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    return `http://127.0.0.1:${server.address().port}`;
  };
}

module.exports = { httpFixture };
