const { createApp } = require("./app");
const config = require("./lib/config");

const app = createApp({ serveStatic: true });

if (require.main === module) {
  app.listen(config.PORT, () => {
    console.log(`TechMunda server listening on http://localhost:${config.PORT}`);
  });
}

module.exports = app;
