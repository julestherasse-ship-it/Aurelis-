/**
 * Configuration publique Aurelis (pas de secrets).
 *
 * Confirmer l’adresse professionnelle avant activation
 * puis mettre à jour les pages légales et redéployer.
 * Ne jamais inventer de numéros d’entreprise ou de TVA.
 */
window.AURELIS_CONFIG = {
  siteUrl: "https://aurelis.ink",
  phone: "+32495380329",
  phoneDisplay: "0495 38 03 29",
  /** Adresse opérationnelle actuelle — conserver jusqu’à vérification de l’e-mail pro */
  email: "julestherasse@gmail.com",
  /** À renseigner après création / vérification DNS (ex. contact@aurelis.ink) — ne pas inventer */
  emailProfessional: "",
  founder: "Jules Therasse",

  /**
   * Identifiants issus des justificatifs Securex. Adresse à confirmer.
   * Miroir des champs Aurelis AI → Paramètres → Entreprise.
   */
  company: {
    commercialName: "Aurelis",
    legalName: "Jules Therasse",
    addressLine: "",
    postalCode: "",
    city: "Mons",
    country: "Belgique",
    companyNumber: "1044.438.788",
    vatNumber: "BE1044438788",
    iban: "",
    paymentTerms: "50% à l’acceptation du devis · 50% avant livraison",
    /** true uniquement quand BCE + TVA + adresse sont officiels */
    legalReady: false,
  },

  /** Laisser vide jusqu’à activation réelle — aucun script pub sans ID + consentement */
  ga4MeasurementId: "",
  googleAdsId: "",
  googleAdsConversionLabel: "",
  /** Landing Ads principale (Search BE francophone) */
  adsLandingPath: "/creation-site-internet/",

  /** Flags produit — ne pas activer en prod avant go-live validé */
  flags: {
    paymentsEnabled: false,
    realQuotesEnabled: false,
    adsLive: false,
    autoEmailsEnabled: false,
  },
};
