// Reads app.json. A web export that lives under a sub-path (the project site serves it at /Grimoire/app) sets
// GRIMOIRE_WEB_BASE_URL so asset and route URLs are built for that path; phones and a root-served build leave it unset.
// GRIMOIRE_LOOK_TEST=1 names the build "Grimoire test" and gives it an id of its own, so it installs beside the real app and never opens its data.
module.exports = ({ config }) => {
  const baseUrl = process.env.GRIMOIRE_WEB_BASE_URL;
  if (process.env.GRIMOIRE_LOOK_TEST === '1') {
    config = { ...config, name: 'Grimoire test', scheme: 'dndapptest', android: { ...config.android, package: 'com.nkvanch.grimoire.looktest' } };
  }
  // GRIMOIRE_PRIVATE_APP=1: the build with the private packs, under an id of its own, so it installs beside the public app and leaves its data alone.
  if (process.env.GRIMOIRE_PRIVATE_APP === '1') {
    config = { ...config, name: 'Grimoire Private', scheme: 'dndappprivate', android: { ...config.android, package: 'com.nkvanch.grimoire.privatebuild' } };
  }
  return baseUrl ? { ...config, experiments: { ...(config.experiments ?? {}), baseUrl } } : config;
};
