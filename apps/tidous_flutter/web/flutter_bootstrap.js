{{flutter_js}}
{{flutter_build_config}}

// Tout est téléchargé et préparé tout de suite ; l'application ne s'ouvre qu'après le choix fait à l'accueil.
_flutter.loader.load({
  onEntrypointLoaded: async (entrypoint) => {
    const engine = await entrypoint.initializeEngine();
    await window.tidousEntry;
    await engine.runApp();
  },
});
