"use strict";

/**
 * Configuration centrale des cryptomonnaies supportées
 * @type {Array<{name: string, symbol: string}>}
 */
const CRYPTOS = [
  { name: "Bitcoin", symbol: "BTC" },
  { name: "Ethereum", symbol: "ETH" },
  { name: "Cardano", symbol: "ADA" },
  { name: "Polkadot", symbol: "DOT" },
  { name: "Cronos", symbol: "CRO" },
  { name: "Polygon", symbol: "MATIC" },
];

const API_BASE_URL = "https://api.coinbase.com/v2/prices";
const REFRESH_INTERVAL_MS = 1000;

/**
 * État interne de l'application pour le suivi en direct
 */
const trackerState = {
  intervalId: null,
  selectedSymbol: null,
  previousPrice: null,
  isFetching: false,
  lastPrice: null,
  historyCount: 0,
  currency: "EUR",
};

/**
 * Références vers les éléments du DOM
 */
const domElements = {
  btcHeroContainer: document.getElementById("btc-hero-container"),
  cryptoTableBody: document.getElementById("crypto-table-body"),
  marketFeedback: document.getElementById("market-feedback"),
  refreshListBtn: document.getElementById("refresh-list-btn"),
  cryptoSelect: document.getElementById("crypto-select"),
  liveDisplay: document.getElementById("live-display"),
  historyList: document.getElementById("price-history-list"),
  historyCount: document.getElementById("history-count"),
  currencyButtons: document.querySelectorAll(".currency-btn"),
};

/**
 * Formateur de devise en Euros adapté à la précision des cryptomonnaies
 * (2 décimales pour les montants >= 1€, jusqu'à 4 décimales pour les centimes)
 * @param {number} amount - Montant numérique à formater
 * @returns {string} Prix formaté en euros
 */
function formatPrice(amount, currency = trackerState.currency) {
  const fractionDigits = amount < 1 ? 4 : 2;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

/**
 * Récupère le prix d'achat en EUR d'une cryptomonnaie via l'API Coinbase
 * Factorisation de l'appel réseau avec validation des données et gestion d'erreurs
 * @param {string} symbol - Symbole de la crypto (ex: "BTC")
 * @returns {Promise<number>} Prix numérique en euros
 */
async function fetchCryptoPrice(symbol, currency = trackerState.currency) {
  if (!symbol || typeof symbol !== "string") {
    throw new Error("Symbole de cryptomonnaie invalide.");
  }

  const cleanSymbol = symbol.trim().toUpperCase();
  const endpoint = `${API_BASE_URL}/${encodeURIComponent(cleanSymbol)}-${currency}/buy`;

  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`Cryptomonnaie non reconnue (${cleanSymbol}).`);
    }
    throw new Error(`Erreur serveur Coinbase (HTTP ${response.status}).`);
  }

  const payload = await response.json();

  if (!payload || !payload.data || typeof payload.data.amount === "undefined") {
    throw new Error("Format de réponse invalide reçu depuis l'API.");
  }

  const parsedPrice = parseFloat(payload.data.amount);
  if (Number.isNaN(parsedPrice)) {
    throw new Error("Le montant retourné n'est pas un nombre valide.");
  }

  return parsedPrice;
}

/**
 * Crée un élément d'affichage d'erreur propre dans le DOM
 * @param {string} message - Message d'erreur à afficher
 * @returns {HTMLDivElement}
 */
function createErrorElement(message) {
  const errorDiv = document.createElement("div");
  errorDiv.className = "error-message";
  errorDiv.textContent = `⚠️ ${message}`;
  return errorDiv;
}

/* ==========================================================================
           I - AFFICHAGE DU PRIX DU BITCOIN DÈS LE CHARGEMENT
========================================================================== */
async function loadInitialBitcoinPrice() {
  domElements.btcHeroContainer.replaceChildren(); //vide complètement le contenu actuel
  const loadingSpan = document.createElement("span");
  loadingSpan.className = "loading-text";
  loadingSpan.textContent = "Récupération du prix du Bitcoin...";
  domElements.btcHeroContainer.appendChild(loadingSpan);

  try {
    const btcPrice = await fetchCryptoPrice("BTC");
    domElements.btcHeroContainer.replaceChildren();

    const priceDiv = document.createElement("div");
    priceDiv.className = "btc-price-value";
    priceDiv.textContent = formatPrice(btcPrice);

    const timeDiv = document.createElement("div");
    timeDiv.className = "btc-sub";
    timeDiv.textContent = `Mis à jour à ${new Date().toLocaleTimeString("fr-FR")}`;

    domElements.btcHeroContainer.append(priceDiv, timeDiv);
  } catch (error) {
    domElements.btcHeroContainer.replaceChildren(
      createErrorElement(
        error.message || "Impossible de récupérer le prix du Bitcoin.",
      ),
    );
  }
}

/* ==========================================================================
           II - AFFICHAGE DES 6 CRYPTOS DANS UN TABLEAU (Boucle + Promise.all)
========================================================================== */
async function loadAllCryptosTable() {
  domElements.refreshListBtn.disabled = true;
  domElements.marketFeedback.replaceChildren();
  domElements.cryptoTableBody.replaceChildren();

  // Préparation des lignes du tableau via une boucle avant la résolution des promesses
  const rowPriceCells = new Map();

  for (const crypto of CRYPTOS) {
    const tr = document.createElement("tr");

    const nameTd = document.createElement("td");
    const nameWrapper = document.createElement("div");
    nameWrapper.className = "crypto-name-cell";
    nameWrapper.textContent = crypto.name;
    nameTd.appendChild(nameWrapper);

    const symbolTd = document.createElement("td");
    const symbolPill = document.createElement("span");
    symbolPill.className = "symbol-pill";
    symbolPill.textContent = crypto.symbol;
    symbolTd.appendChild(symbolPill);

    const priceTd = document.createElement("td");
    priceTd.className = "price-cell loading-text";
    priceTd.textContent = "Chargement...";

    tr.append(nameTd, symbolTd, priceTd);
    domElements.cryptoTableBody.appendChild(tr);

    rowPriceCells.set(crypto.symbol, priceTd);
  }

  try {
    // Exécution simultanée des 6 appels API via Promise.all
    const results = await Promise.all(
      CRYPTOS.map(async (crypto) => {
        const price = await fetchCryptoPrice(crypto.symbol);
        return { symbol: crypto.symbol, price };
      }),
    );

    // Mise à jour du DOM avec les résultats
    for (const item of results) {
      const cell = rowPriceCells.get(item.symbol);
      if (cell) {
        cell.className = "price-cell";
        cell.textContent = formatPrice(item.price);
      }
    }
  } catch (error) {
    domElements.marketFeedback.replaceChildren(
      createErrorElement(
        error.message ||
          "Erreur lors du chargement de la liste des cryptomonnaies.",
      ),
    );
    // Marquage des cellules encore en attente
    for (const cell of rowPriceCells.values()) {
      if (cell.classList.contains("loading-text")) {
        cell.className = "price-cell trend-down";
        cell.textContent = "Indisponible";
      }
    }
  } finally {
    domElements.refreshListBtn.disabled = false;
  }
}

/* ==========================================================================
           III - GÉNÉRATION DYNAMIQUE DU SÉLECTEUR <SELECT>
========================================================================== */
function populateCryptoSelect() {
  domElements.cryptoSelect.replaceChildren();

  // Option par défaut
  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "-- Sélectionnez une cryptomonnaie --";
  domElements.cryptoSelect.appendChild(defaultOption);

  // Génération des options à partir du tableau CRYPTOS
  for (const crypto of CRYPTOS) {
    const option = document.createElement("option");
    option.value = crypto.symbol;
    option.textContent = `${crypto.name} (${crypto.symbol})`;
    domElements.cryptoSelect.appendChild(option);
  }
}

/* ==========================================================================
           IV & V - MISE À JOUR AUTOMATIQUE (1s) & INDICATEUR DE VARIATION
========================================================================== */

/**
 * Détermine l'indicateur visuel (icône, classe texte, classe conteneur, libellé)
 * en comparant l'ancien prix et le nouveau prix.
 * @param {number|null} previousPrice
 * @param {number} currentPrice
 */
function getPriceTrendMetadata(previousPrice, currentPrice) {
  if (previousPrice === null || currentPrice === previousPrice) {
    return {
      icon: "➡️",
      textClass: "trend-neutral",
      boxClass: "box-trend-neutral",
      label: previousPrice === null ? "Prix initial relevé" : "Prix stable",
    };
  }

  if (currentPrice > previousPrice) {
    return {
      icon: "🔼",
      textClass: "trend-up",
      boxClass: "box-trend-up",
      label: "En hausse",
    };
  }

  return {
    icon: "🔽",
    textClass: "trend-down",
    boxClass: "box-trend-down",
    label: "En baisse",
  };
}

/**
 * Met à jour l'affichage du suivi en direct pour le symbole actif
 * @param {string} symbol
 */
async function refreshSelectedCryptoPrice(symbol) {
  // Évite le chevauchement de requêtes si l'API met plus d'1 seconde à répondre
  if (trackerState.isFetching || trackerState.selectedSymbol !== symbol) {
    return;
  }

  trackerState.isFetching = true;

  try {
    const currentPrice = await fetchCryptoPrice(symbol);

    // Vérifie que l'utilisateur n'a pas changé de sélection pendant l'appel réseau
    if (trackerState.selectedSymbol !== symbol) {
      return;
    }

    const cryptoObj = CRYPTOS.find((c) => c.symbol === symbol);
    const cryptoLabel = cryptoObj
      ? `${cryptoObj.name} (${cryptoObj.symbol})`
      : symbol;
    const trend = getPriceTrendMetadata(
      trackerState.previousPrice,
      currentPrice,
    );

    // Mise à jour de l'état précédent pour la prochaine comparaison
    trackerState.previousPrice = currentPrice;

    // Enregistrer dans l'historique (uniquement si le prix a changé)
    recordPriceChange(currentPrice);

    // Reconstruction propre du DOM de la boîte d'affichage
    domElements.liveDisplay.className = `live-display-box ${trend.boxClass}`;
    domElements.liveDisplay.replaceChildren();

    const titleEl = document.createElement("div");
    titleEl.className = "live-crypto-title";
    titleEl.textContent = cryptoLabel;

    const priceRowEl = document.createElement("div");
    priceRowEl.className = `live-price-row ${trend.textClass}`;

    const iconSpan = document.createElement("span");
    iconSpan.setAttribute("aria-hidden", "true");
    iconSpan.textContent = trend.icon;

    const priceSpan = document.createElement("span");
    priceSpan.textContent = formatPrice(currentPrice);

    priceRowEl.append(iconSpan, priceSpan);

    const metaEl = document.createElement("div");
    metaEl.className = "live-meta";

    const pulseDot = document.createElement("span");
    pulseDot.className = "pulse-dot";

    const statusText = document.createElement("span");
    statusText.textContent = `${trend.label} • Actualisé à ${new Date().toLocaleTimeString("fr-FR")}`;

    metaEl.append(pulseDot, statusText);
    domElements.liveDisplay.append(titleEl, priceRowEl, metaEl);
  } catch (error) {
    if (trackerState.selectedSymbol === symbol) {
      domElements.liveDisplay.className = "live-display-box";
      domElements.liveDisplay.replaceChildren(
        createErrorElement(
          error.message || "Erreur lors de l'actualisation du cours.",
        ),
      );
    }
  } finally {
    trackerState.isFetching = false;
  }
}

/**
 * Arrête proprement le timer actif s'il existe
 */
function stopLiveTracking() {
  if (trackerState.intervalId !== null) {
    clearInterval(trackerState.intervalId);
    trackerState.intervalId = null;
  }
  trackerState.selectedSymbol = null;
  trackerState.previousPrice = null;
  trackerState.isFetching = false;
}

/**
 * Gestionnaire de changement du <select>
 * Nettoie l'ancien intervalle, réinitialise le prix précédent et lance le suivi à 1s
 * @param {Event} event
 */
function handleCryptoSelectionChange(event) {
  const chosenSymbol = event.target.value;

  // Nettoyage systématique de l'ancien timer
  stopLiveTracking();

  if (!chosenSymbol) {
    domElements.liveDisplay.className = "live-display-box";
    domElements.liveDisplay.replaceChildren();
    const placeholder = document.createElement("p");
    placeholder.className = "live-placeholder";
    placeholder.textContent =
      "Sélectionnez une cryptomonnaie dans le menu ci-dessus pour démarrer le suivi en temps réel.";
    domElements.liveDisplay.appendChild(placeholder);
    return;
  }

  // Vérification que le symbole fait bien partie des cryptos connues (gestion cas limite)
  const isKnownCrypto = CRYPTOS.some(
    (crypto) => crypto.symbol === chosenSymbol,
  );
  if (!isKnownCrypto) {
    domElements.liveDisplay.className = "live-display-box";
    domElements.liveDisplay.replaceChildren(
      createErrorElement(
        `La cryptomonnaie "${chosenSymbol}" n'est pas reconnue.`,
      ),
    );
    return;
  }

  // Initialisation du nouveau suivi
  trackerState.selectedSymbol = chosenSymbol;
  trackerState.previousPrice = null;

  domElements.liveDisplay.className = "live-display-box";
  domElements.liveDisplay.replaceChildren();
  const loadingEl = document.createElement("p");
  loadingEl.className = "loading-text";
  loadingEl.textContent = `Connexion au flux en direct pour ${chosenSymbol}...`;
  domElements.liveDisplay.appendChild(loadingEl);

  // Premier appel immédiat, puis rafraîchissement toutes les secondes
  resetPriceHistory();
  refreshSelectedCryptoPrice(chosenSymbol);
  resetPriceHistory();
  trackerState.intervalId = setInterval(() => {
    refreshSelectedCryptoPrice(chosenSymbol);
  }, REFRESH_INTERVAL_MS);
}

/* ==========================================================================
           BONUS - HISTORIQUE DES PRIX
========================================================================== */

/**
 * Réinitialise l'historique lors d'un changement de cryptomonnaie
 */
function resetPriceHistory() {
  trackerState.lastPrice = null;
  trackerState.historyCount = 0;
  domElements.historyCount.textContent = "0 variation";

  const emptyItem = document.createElement("li");
  emptyItem.className = "history-empty";
  emptyItem.textContent = "En attente d'un changement de prix...";
  domElements.historyList.replaceChildren(emptyItem);
}

/**
 * Ajoute une entrée dans l'historique uniquement si le prix a changé
 * @param {number} newPrice - Le nouveau prix récupéré depuis l'API
 */
function recordPriceChange(newPrice, currency = trackerState.currency) {
  // Condition clé du bonus : on ignore si le prix est identique au précédent
  if (trackerState.lastPrice === newPrice) {
    return;
  }

  // Supprimer le message d'attente lors de la toute première entrée
  if (trackerState.historyCount === 0) {
    domElements.historyList.replaceChildren();
  }

  // Déterminer la tendance par rapport au prix précédent
  let trendIcon = "➡️";
  let trendClass = "trend-neutral";

  if (trackerState.lastPrice !== null) {
    if (newPrice > trackerState.lastPrice) {
      trendIcon = "🔼";
      trendClass = "trend-up";
    } else if (newPrice < trackerState.lastPrice) {
      trendIcon = "🔽";
      trendClass = "trend-down";
    }
  }

  // Mise à jour de l'état
  trackerState.lastPrice = newPrice;
  trackerState.historyCount += 1;

  // Formatage de l'heure locale (HH:MM:SS) et du prix
  const timeString = new Date().toLocaleTimeString("fr-FR");
  const formattedPrice = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: currency,
  }).format(newPrice);

  // Création sécurisée des éléments DOM (sans innerHTML)
  const li = document.createElement("li");
  li.className = "history-item";

  const priceSpan = document.createElement("span");
  priceSpan.className = trendClass;
  priceSpan.textContent = `${trendIcon} ${formattedPrice}`;

  const timeSpan = document.createElement("span");
  timeSpan.className = "history-time";
  timeSpan.textContent = timeString;

  li.append(priceSpan, timeSpan);

  // prepend() place toujours le prix le plus récent tout en haut de la liste
  domElements.historyList.prepend(li);

  if (domElements.historyList.children.length > 10) {
    domElements.historyList.lastElementChild.remove();
  }

  // Mise à jour du compteur
  const label = trackerState.historyCount > 1 ? "variations" : "variation";
  domElements.historyCount.textContent = `${trackerState.historyCount} ${label}`;
}

/* ==========================================================================
           BONUS - CHANGEMENT DE DEVISE
========================================================================== */

/**
 * Met à jour la devise sélectionnée et rafraîchit l'interface
 */
async function handleCurrencyChange(newCurrency) {
  if (newCurrency !== "EUR" && newCurrency !== "USD") {
    return;
  }
  if (trackerState.currency === newCurrency) {
    return;
  }

  trackerState.currency = newCurrency;

  // Mise à jour visuelle des boutons
  domElements.currencyButtons.forEach((btn) => {
    const isActive = btn.dataset.currency === trackerState.currency;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  });

  // Réinitialisation de la comparaison et de l'historique pour éviter une fausse variation
  trackerState.previousPrice = null;
  resetPriceHistory();

  const selectedSymbol =
    trackerState.selectedSymbol || domElements.cryptoSelect.value;

  await Promise.all([
    loadInitialBitcoinPrice(),
    loadAllCryptosTable(),
    selectedSymbol
      ? refreshSelectedCryptoPrice(selectedSymbol)
      : Promise.resolve(),
  ]);
}

/* ==========================================================================
           INITIALISATION DE L'APPLICATION AU CHARGEMENT DU DOM
========================================================================== */
function initApp() {
  populateCryptoSelect();

  // Écouteurs d'événements
  domElements.cryptoSelect.addEventListener(
    "change",
    handleCryptoSelectionChange,
  );
  domElements.currencyButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      handleCurrencyChange(btn.dataset.currency);
    });
  });
  domElements.refreshListBtn.addEventListener("click", loadAllCryptosTable);

  // Nettoyage du timer si l'utilisateur quitte la page
  window.addEventListener("beforeunload", stopLiveTracking);

  // Chargements initiaux (Sections I et II)
  loadInitialBitcoinPrice();
  loadAllCryptosTable();
}

document.addEventListener("DOMContentLoaded", initApp);
