(() => {
  const routes = new Map([
    ['servers','servers'], ['hosting','hosting'], ['docs','docs'],
    ['community','community'], ['releases','release-notes'], ['resources','resources'],
    ['stats','player-stats'], ['about','about']
  ]);
  const route = routes.get(location.hash.slice(1)) || 'servers';
  location.replace('/vodka/online/' + route + '/' + location.search);
})();
