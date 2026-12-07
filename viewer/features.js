// Optional tracking, chosen at init (features in data/config.yaml). A folder without the setting keeps occupations on.
export const FEATURES = {
  occupations: 'beroepen als gestructureerde gegevens, met de Beroepen-pagina en de kaartlaag',
  religion: 'kerkgenootschap per persoon en per kerkboek, met de Religie-pagina, gemengde huwelijken en de kaartlaag',
};
export const featuresOf = (config) => new Set(Array.isArray(config?.features) ? config.features : ['occupations']);
