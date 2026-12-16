module.exports = {
  presets: [
    ["@babel/preset-env", { targets: { node: "current" } }],
    ["@babel/preset-react", { runtime: "automatic" }],
    "@babel/preset-typescript",
  ],
  plugins: [
    function viteTestEnvironment({ types: t }) {
      return {
        visitor: {
          MemberExpression(path) {
            const { object, property, computed } = path.node;
            if (!t.isMetaProperty(object) || object.meta.name !== "import" ||
                object.property.name !== "meta" ||
                !(computed ? t.isStringLiteral(property, { value: "env" }) : t.isIdentifier(property, { name: "env" }))) return;
            // Load a fixed test environment without reading Vite's local or production dotenv files.
            path.replaceWith(t.valueToNode({
              VITE_API_URL: "https://api.nexora.test",
              BASE_URL: "/",
              MODE: "test",
              DEV: false,
              PROD: false,
              SSR: false,
            }));
          },
        },
      };
    },
  ],
};
