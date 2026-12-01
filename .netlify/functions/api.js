const serverless = require("serverless-http");
const { createApp } = require("../../app");

const app = createApp({ serveStatic: false });
const handler = serverless(app, {
  binary: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
});

exports.handler = async (event, context) => {
  // Preserve /api prefix expectations from redirects
  if (event.path && event.path.startsWith("/.netlify/functions/api")) {
    event.path = event.path.replace("/.netlify/functions/api", "/api") || "/api";
  }
  return handler(event, context);
};
