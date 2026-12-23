(function () {
  "use strict";

  var STORAGE_KEY = "evergreen-trees-v1";
  var OWNER_KEY = "evergreen-owner-v1";
  var OWNER_CODE_PREFIX = "evergreen-owner-code-v1:";
  var GIFT_REVEAL_PROGRESS_PREFIX = "evergreen-gifts-opened-v1:";
  var DEFAULT_TREE_DECORATIONS = { lights: true, garland: false, baubles: true, candyCanes: false, snowflakes: false };
  var DEFAULT_GIFT_DECORATIONS = { ribbon: true, bow: true, tag: false, sparkles: false, snowflake: false };
  var GIFT_SHAPES = ["cube", "cuboid", "cylinder"];
  var ORNAMENT_POSITIONS = [
    [44, 27], [31, 45], [61, 43], [48, 54], [24, 66],
    [73, 65], [40, 73], [58, 76], [33, 84], [68, 85],
    [49, 91], [18, 79], [81, 76]
  ];
  var selectedTheme = "forest";
  var selectedWrap = "cranberry";
  var selectedGiftShape = "classic";
  var toastTimer;
  var currentTree = null;
  var isOwnerView = false;
  var editingTreeId = null;
  var treeViewer = null;
  var previewTrigger = null;
  var currentOwnerCode = null;
  var supabaseClient = null;
  var cloudConfigured = false;
  var currentGiftStep = 1;
  var giftSubmitting = false;
  var giftSubmittedThisVisit = false;
  var giftOpeningState = { gifts: [], index: 0, opened: false, summary: false };

  var elements = {
    stage: document.getElementById("tree-stage"),
    heading: document.getElementById("tree-heading"),
    caption: document.getElementById("tree-caption"),
    ornaments: document.getElementById("ornaments"),
    gifts: document.getElementById("gifts-under-tree"),
    stageGiftPreview: document.getElementById("tree-gift-preview"),
    stageGiftBox: document.getElementById("tree-gift-box"),
    giftCount: document.getElementById("gift-count"),
    treeForm: document.getElementById("tree-form"),
    treeTools: document.getElementById("tree-tools"),
    giftTools: document.getElementById("gift-tools"),
    emptyState: document.getElementById("empty-state"),
    restoreForm: document.getElementById("restore-form"),
    controlsTitle: document.getElementById("controls-title"),
    shareUrl: document.getElementById("share-url"),
    ownerId: document.getElementById("owner-id"),
    ownerIdHelp: document.getElementById("owner-id-help"),
    ownerCodeBox: document.getElementById("owner-code-box"),
    ownerCodeValue: document.getElementById("owner-code-value"),
    storageNotice: document.getElementById("storage-notice-text"),
    createStorageHelp: document.getElementById("create-storage-help"),
    emptyStateCopy: document.getElementById("empty-state-copy"),
    restoreOwnerCode: document.getElementById("restore-owner-code"),
    restoreOwnerCodeLabel: document.getElementById("restore-owner-code-label"),
    recipientMessage: document.getElementById("recipient-message"),
    toast: document.getElementById("toast"),
    giftPreviewOverlay: document.getElementById("gift-preview-overlay"),
    giftPreviewScene: document.getElementById("gift-preview-scene"),
    giftPreviewBox: document.getElementById("gift-preview-box"),
    previewRecipient: document.getElementById("preview-recipient"),
    previewBoxTag: document.getElementById("preview-box-tag"),
    previewOpenButton: document.getElementById("open-gift-preview"),
    stepNumberCurrent: document.getElementById("step-number-current"),
    giftStepBack: document.getElementById("gift-step-back"),
    giftStepNext: document.getElementById("gift-step-next"),
    giftStepHint: document.getElementById("gift-step-hint"),
    giftSubmit: document.getElementById("gift-submit"),
    giftReviewSummary: document.getElementById("gift-review-summary"),
    giftOpeningOverlay: document.getElementById("gift-opening-overlay"),
    giftOpeningDialog: document.querySelector(".gift-opening-dialog"),
    giftOpeningProgress: document.getElementById("gift-opening-progress"),
    giftOpeningTitle: document.getElementById("gift-opening-title"),
    giftOpeningBox: document.getElementById("gift-opening-box"),
    giftOpeningMessage: document.getElementById("gift-opening-message"),
    giftOpeningSender: document.getElementById("gift-opening-sender"),
    giftOpeningNote: document.getElementById("gift-opening-note"),
    giftSenderList: document.getElementById("gift-sender-list"),
    giftOpeningAction: document.getElementById("gift-opening-action"),
    openGiftsButton: document.getElementById("open-gifts")
  };

  function readTrees() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return {};
      var parsed = JSON.parse(saved);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      showToast("Couldn't read saved trees from this browser.");
      return {};
    }
  }

  function saveTrees(trees) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trees));
      return true;
    } catch (error) {
      showToast("Couldn't save this tree. Check your browser storage settings.");
      return false;
    }
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
    }
    var id = "";
    while (id.length < 16) id += Math.floor(Math.random() * 16).toString(16);
    return id.toUpperCase();
  }

  function isCloudMode() {
    return cloudConfigured;
  }

  function createOwnerCode() {
    if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
      throw new Error("Secure random codes need a secure connection. Open the hosted HTTPS website and try again.");
    }
    var bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes).map(function (byte) {
      return byte.toString(16).padStart(2, "0");
    }).join("");
  }

  function saveOwnerAccess(id, code) {
    localStorage.setItem(OWNER_KEY, id);
    localStorage.setItem(OWNER_CODE_PREFIX + id, code);
  }

  function getOwnerCode(id) {
    try {
      return localStorage.getItem(OWNER_CODE_PREFIX + id);
    } catch (error) {
      showToast("Couldn't read the private recovery code from this browser.");
      return null;
    }
  }

  function getSavedOwnerId() {
    try {
      return localStorage.getItem(OWNER_KEY);
    } catch (error) {
      showToast("Couldn't read the saved tree ID from this browser.");
      return null;
    }
  }

  async function callRpc(name, parameters) {
    if (!supabaseClient) {
      throw new Error("Supabase didn't load. Check your internet connection and reload the page.");
    }
    var result = await supabaseClient.rpc(name, parameters);
    if (result.error) throw new Error(result.error.message);
    return result.data;
  }

  function setBackendNotice() {
    if (supabaseClient) {
      elements.storageNotice.textContent = "Online sharing is connected. Keep your private recovery code safe.";
      elements.createStorageHelp.textContent = "No account needed. Save your tree ID and private recovery code.";
      elements.emptyStateCopy.textContent = "We couldn't find this tree online. Check the link or ask the owner to share it again.";
    } else if (cloudConfigured) {
      elements.storageNotice.textContent = "Online sharing setup is incomplete. Check the Supabase URL, public key, and connection.";
      elements.createStorageHelp.textContent = "Online setup is incomplete. Tree creation is unavailable until Supabase is ready.";
      elements.emptyStateCopy.textContent = "Online setup is incomplete. Check the Supabase settings and reload this page.";
    } else {
      elements.storageNotice.textContent = "First look · This version saves on this device. Configure Supabase to enable sharing.";
      elements.createStorageHelp.textContent = "No account needed. Your tree gets its own ID.";
      elements.emptyStateCopy.textContent = "Tree links work across devices once online storage is connected. For now, open the link in the same browser where the tree was created.";
    }
  }

  function safeText(value, fallback) {
    return typeof value === "string" && value.trim() ? value.trim() : fallback;
  }

  function getTreeIdFromUrl() {
    return new URLSearchParams(window.location.search).get("tree");
  }

  function makeShareUrl(id) {
    var url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("tree", id);
    return url.toString();
  }

  function setView(view) {
    elements.treeForm.classList.toggle("hidden", view !== "create");
    elements.treeTools.classList.toggle("hidden", view !== "owner");
    elements.giftTools.classList.toggle("hidden", view !== "gift");
    elements.stageGiftPreview.classList.toggle("hidden", view !== "gift");
    elements.stage.classList.toggle("gift-preview-active", view === "gift");
    elements.emptyState.classList.toggle("hidden", view !== "empty");
    elements.restoreForm.classList.toggle("hidden", view !== "create");
    elements.restoreOwnerCode.classList.toggle("hidden", !isCloudMode());
    elements.restoreOwnerCodeLabel.classList.toggle("hidden", !isCloudMode());
    elements.restoreOwnerCode.required = isCloudMode();
    elements.controlsTitle.textContent = view === "create" ? "Create your tree" : view === "owner" ? "Your tree is ready" : view === "gift" ? "Leave a little gift" : "A little magic awaits";
    if (view === "gift") {
      setGiftStep(1);
    } else {
      elements.stepNumberCurrent.textContent = view === "owner" ? "02" : "01";
    }
    if (view === "gift") updateGiftBoxPreview();
    document.getElementById("tree-heading").textContent = view === "create" ? "Your tree is waiting" : view === "empty" ? "Not here just yet" : elements.heading.textContent;
  }

  function setGiftStep(step) {
    currentGiftStep = Math.max(1, Math.min(3, step));
    document.querySelectorAll(".gift-step").forEach(function (section) {
      section.classList.toggle("hidden", Number(section.dataset.giftStep) !== currentGiftStep);
    });
    elements.stepNumberCurrent.textContent = String(currentGiftStep).padStart(2, "0");
    elements.giftStepBack.classList.toggle("hidden", currentGiftStep === 1);
    elements.giftStepNext.classList.toggle("hidden", currentGiftStep === 3);
    document.getElementById("gift-step-next-label").textContent = currentGiftStep === 1
      ? "Choose the wrapping"
      : "Review your gift";
    elements.giftSubmit.classList.toggle("hidden", currentGiftStep !== 3);
    elements.giftStepHint.textContent = [
      "First, add your name and a little note.",
      "Choose wrapping, a shape, and decorations.",
      "Review it, then leave one gift this visit. Refresh to leave another."
    ][currentGiftStep - 1];
    if (currentGiftStep === 3) {
      elements.giftReviewSummary.textContent = giftSubmittedThisVisit
        ? "Your little surprise is already tucked under " + safeText(currentTree && currentTree.ownerName, "your friend") + "'s tree."
        : "Your gift for " + safeText(currentTree && currentTree.ownerName, "someone special") + " is ready.";
    }
  }

  function setTheme(theme) {
    selectedTheme = theme;
    elements.stage.classList.remove("theme-forest", "theme-berry", "theme-snow", "theme-midnight", "theme-candy");
    elements.stage.classList.add("theme-" + theme);
    if (treeViewer) treeViewer.setTheme(theme);
    document.querySelectorAll(".theme-choice").forEach(function (button) {
      var selected = button.dataset.theme === theme;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function getDecorationOptions(selector, defaults) {
    var options = {};
    Object.keys(defaults).forEach(function (name) {
      var input = document.querySelector(selector + '[value="' + name + '"]');
      options[name] = input ? input.checked : defaults[name];
    });
    return options;
  }

  function applyTreeDecorations(options) {
    document.querySelectorAll(".tree-decoration").forEach(function (input) {
      var enabled = options && typeof options[input.value] === "boolean" ? options[input.value] : DEFAULT_TREE_DECORATIONS[input.value];
      input.checked = enabled;
    });
    if (treeViewer) treeViewer.setDecorations(getDecorationOptions(".tree-decoration", DEFAULT_TREE_DECORATIONS));
  }

  function updateGiftBoxPreview() {
    var decorations = getDecorationOptions(".gift-decoration", DEFAULT_GIFT_DECORATIONS);
    var recipient = currentTree ? safeText(currentTree.ownerName, "YOU").toUpperCase() : "YOU";
    elements.giftPreviewBox.dataset.wrap = selectedWrap;
    elements.giftPreviewBox.dataset.shape = selectedGiftShape;
    elements.giftPreviewBox.classList.toggle("has-ribbon", decorations.ribbon);
    elements.giftPreviewBox.classList.toggle("has-bow", decorations.bow);
    elements.giftPreviewBox.classList.toggle("has-tag", decorations.tag);
    elements.giftPreviewBox.classList.toggle("has-sparkles", decorations.sparkles);
    elements.giftPreviewBox.classList.toggle("has-snowflake", decorations.snowflake);
    elements.stageGiftBox.dataset.wrap = selectedWrap;
    elements.stageGiftBox.dataset.shape = selectedGiftShape;
    elements.stageGiftBox.classList.toggle("has-ribbon", decorations.ribbon);
    elements.stageGiftBox.classList.toggle("has-bow", decorations.bow);
    elements.stageGiftBox.classList.toggle("has-tag", decorations.tag);
    elements.stageGiftBox.classList.toggle("has-sparkles", decorations.sparkles);
    elements.stageGiftBox.classList.toggle("has-snowflake", decorations.snowflake);
    elements.previewRecipient.textContent = recipient;
    elements.previewBoxTag.textContent = "FOR " + recipient;
    [elements.giftPreviewBox, elements.stageGiftBox].forEach(function (box) {
      box.querySelectorAll(".surface-decoration-tag").forEach(function (tag) {
        tag.textContent = "FOR " + recipient;
      });
    });
  }

  function closeGiftBoxPreview() {
    elements.giftPreviewOverlay.classList.add("hidden");
    elements.giftPreviewOverlay.setAttribute("aria-hidden", "true");
    elements.giftPreviewScene.classList.remove("is-open");
    elements.previewOpenButton.setAttribute("aria-expanded", "false");
    elements.previewOpenButton.querySelector("span").textContent = "Open the gift box";
    if (previewTrigger) previewTrigger.focus();
  }

  function openGiftBoxPreview(trigger) {
    updateGiftBoxPreview();
    previewTrigger = trigger;
    elements.giftPreviewOverlay.classList.remove("hidden");
    elements.giftPreviewOverlay.setAttribute("aria-hidden", "false");
    elements.giftPreviewScene.classList.remove("is-open");
    elements.previewOpenButton.setAttribute("aria-expanded", "false");
    elements.previewOpenButton.querySelector("span").textContent = "Open the gift box";
    document.getElementById("close-gift-preview").focus();
  }

  function setGiftDecorationOptions(options) {
    document.querySelectorAll(".gift-decoration").forEach(function (input) {
      input.checked = options && typeof options[input.value] === "boolean" ? options[input.value] : DEFAULT_GIFT_DECORATIONS[input.value];
    });
  }

  function getGiftShape(decorations) {
    if (decorations && decorations.shapeCylinder === true) return "cylinder";
    if (decorations && decorations.shapeCube === true) return "cube";
    if (decorations && (decorations.shapeTall === true || decorations.shapeWide === true)) return "cuboid";
    return "cuboid";
  }

  function getGiftDecorationOptions() {
    var decorations = getDecorationOptions(".gift-decoration", DEFAULT_GIFT_DECORATIONS);
    decorations.shapeCube = selectedGiftShape === "cube";
    decorations.shapeCuboid = selectedGiftShape === "cuboid";
    decorations.shapeCylinder = selectedGiftShape === "cylinder";
    return decorations;
  }

  function selectGiftShape(shape) {
    selectedGiftShape = GIFT_SHAPES.indexOf(shape) !== -1 ? shape : "cuboid";
    document.querySelectorAll(".gift-shape-choice").forEach(function (button) {
      var selected = button.dataset.shape === selectedGiftShape;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    updateGiftBoxPreview();
  }

  function addCylinderPreview(box) {
    var body = box.querySelector(".gift-preview-body");
    var cylinderBody = document.createElement("div");
    cylinderBody.className = "gift-cylinder-body";
    for (var side = 0; side < 16; side += 1) {
      var face = document.createElement("span");
      face.className = "gift-cylinder-side" + (side % 4 === 0 ? " gift-ribbon-panel" : "");
      face.style.setProperty("--facet-angle", (side * 22.5) + "deg");
      cylinderBody.appendChild(face);
    }
    ["top", "bottom"].forEach(function (sideName) {
      var cap = document.createElement("span");
      cap.className = "gift-cylinder-cap gift-cylinder-cap-" + sideName;
      cylinderBody.appendChild(cap);
    });
    body.appendChild(cylinderBody);

    var lid = box.querySelector(".gift-preview-lid");
    var cylinderLid = document.createElement("div");
    cylinderLid.className = "gift-cylinder-lid";
    for (var lidSide = 0; lidSide < 16; lidSide += 1) {
      var lidFace = document.createElement("span");
      lidFace.className = "gift-cylinder-side" + (lidSide % 4 === 0 ? " gift-ribbon-panel" : "");
      lidFace.style.setProperty("--facet-angle", (lidSide * 22.5) + "deg");
      cylinderLid.appendChild(lidFace);
    }
    var lidCap = document.createElement("span");
    lidCap.className = "gift-cylinder-cap gift-cylinder-cap-top";
    cylinderLid.appendChild(lidCap);
    var cylinderBow = document.createElement("span");
    cylinderBow.className = "gift-cylinder-bow";
    cylinderLid.appendChild(cylinderBow);
    lid.appendChild(cylinderLid);
  }

  function addGiftSurfaceDecorations(box) {
    var surfaces = box.querySelectorAll(
      ".preview-front, .preview-back, .preview-left, .preview-right, .preview-lid-top, " +
      ".gift-cylinder-body .gift-cylinder-side, .gift-cylinder-body .gift-cylinder-cap-top"
    );
    surfaces.forEach(function (surface) {
      var sparkles = document.createElement("span");
      sparkles.className = "surface-decoration surface-decoration-sparkles";
      sparkles.textContent = "✧ ✦";
      var snowflake = document.createElement("span");
      snowflake.className = "surface-decoration surface-decoration-snowflake";
      snowflake.textContent = "❄";
      surface.append(sparkles, snowflake);
    });

    var tagSurfaces = box.querySelectorAll(
      ".preview-front, .preview-back, .preview-left, .preview-right, .gift-cylinder-body .gift-ribbon-panel"
    );
    tagSurfaces.forEach(function (surface) {
      var tag = document.createElement("span");
      tag.className = "surface-decoration surface-decoration-tag";
      tag.textContent = "FOR YOU";
      surface.appendChild(tag);
    });
  }

  function selectWrap(wrap) {
    var found = false;
    document.querySelectorAll(".wrap-choice").forEach(function (choice) {
      var selected = choice.dataset.wrap === wrap;
      choice.classList.toggle("selected", selected);
      choice.setAttribute("aria-pressed", String(selected));
      if (selected) found = true;
    });
    selectedWrap = found ? wrap : "cranberry";
  }

  function renderTree(tree) {
    currentTree = tree;
    setTheme(tree.theme || "forest");
    applyTreeDecorations(tree.decorations);
    elements.heading.textContent = safeText(tree.treeName, safeText(tree.ownerName, "Your") + "'s tree");
    elements.caption.textContent = "a little wonder, just for " + safeText(tree.ownerName, "you");
    elements.ornaments.replaceChildren();
    ORNAMENT_POSITIONS.forEach(function (position) {
      var ornament = document.createElement("span");
      ornament.className = "ornament";
      ornament.style.left = position[0] + "%";
      ornament.style.top = position[1] + "%";
      elements.ornaments.appendChild(ornament);
    });
    renderGifts(tree.gifts || []);
  }

  function renderGifts(gifts) {
    elements.gifts.replaceChildren();
    gifts.slice(0, 8).forEach(function (gift, index) {
      var box = document.createElement("span");
      var decorations = gift.decorations && typeof gift.decorations === "object" ? gift.decorations : DEFAULT_GIFT_DECORATIONS;
      var shape = getGiftShape(decorations);
      box.className = "gift-box gift-" + (gift.wrap || "cranberry") + " gift-shape-" + shape;
      if (decorations.ribbon === false) box.classList.add("no-ribbon");
      box.style.left = (index * 27 + (index % 2 ? 18 : 1)) + "px";
      box.style.zIndex = String(index % 3);
      box.setAttribute("aria-label", shape + " gift wrapped with " + (gift.wrap || "cranberry") + " paper");
      if (decorations.bow !== false) {
        var bow = document.createElement("span");
        bow.className = "bow";
        box.appendChild(bow);
      }
      if (decorations.tag) {
        var tag = document.createElement("span");
        tag.className = "gift-tag";
        box.appendChild(tag);
      }
      if (decorations.sparkles) {
        var sparkles = document.createElement("span");
        sparkles.className = "gift-sparkles";
        sparkles.textContent = "✧";
        box.appendChild(sparkles);
      }
      if (decorations.snowflake) {
        var snowflake = document.createElement("span");
        snowflake.className = "gift-snowflake";
        snowflake.textContent = "❄";
        box.appendChild(snowflake);
      }
      elements.gifts.appendChild(box);
    });
    if (treeViewer) treeViewer.setGifts(gifts);
    var count = gifts.length;
    elements.giftCount.textContent = count === 0 ? "No gifts just yet" : count + (count === 1 ? " little gift" : " little gifts");
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      elements.toast.classList.remove("visible");
    }, 2800);
  }

  function isChristmasDay() {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Colombo",
      month: "numeric",
      day: "numeric"
    }).formatToParts(new Date());
    var month = parts.find(function (part) { return part.type === "month"; });
    var day = parts.find(function (part) { return part.type === "day"; });
    return month && month.value === "12" && day && day.value === "25";
  }

  function getOpenedGiftCount(treeId) {
    try {
      var savedCount = localStorage.getItem(GIFT_REVEAL_PROGRESS_PREFIX + treeId);
      if (savedCount === null) return 0;
      if (!/^\d+$/.test(savedCount)) {
        showToast("Saved gift-opening progress is invalid. The reveal will start again.");
        return 0;
      }
      var count = Number(savedCount);
      if (!Number.isSafeInteger(count)) {
        showToast("Saved gift-opening progress is invalid. The reveal will start again.");
        return 0;
      }
      return count;
    } catch (error) {
      showToast("Couldn't read saved gift-opening progress.");
      return 0;
    }
  }

  function saveOpenedGiftCount(treeId, count) {
    try {
      localStorage.setItem(GIFT_REVEAL_PROGRESS_PREFIX + treeId, String(count));
      return true;
    } catch (error) {
      showToast("Couldn't save gift-opening progress on this device.");
      return false;
    }
  }

  function updateOpenGiftsButton(tree) {
    if (!tree) return;
    if (!isChristmasDay()) {
      elements.openGiftsButton.disabled = true;
      elements.openGiftsButton.textContent = "Gifts are wrapped until December 25";
      return;
    }
    elements.openGiftsButton.disabled = false;
    var gifts = Array.isArray(tree.gifts) ? tree.gifts : [];
    var openedCount = getOpenedGiftCount(tree.id);
    if (gifts.length > 0 && openedCount >= gifts.length) {
      elements.openGiftsButton.textContent = "View sender names";
    } else if (openedCount > 0) {
      elements.openGiftsButton.textContent = "Open new Christmas gifts";
    } else {
      elements.openGiftsButton.textContent = "Open your Christmas gifts";
    }
  }

  function renderGiftReveal() {
    var gifts = giftOpeningState.gifts;
    var gift = gifts[giftOpeningState.index];
    var isSummary = giftOpeningState.summary;
    elements.giftOpeningDialog.classList.toggle("is-summary", isSummary);
    elements.giftOpeningProgress.textContent = isSummary
      ? "ALL " + gifts.length + " GIFTS OPENED"
      : "GIFT " + (giftOpeningState.index + 1) + " OF " + gifts.length;
    elements.giftOpeningTitle.textContent = isSummary ? "Every little gift, opened" : "A little surprise for you";
    elements.giftOpeningBox.classList.toggle("is-open", giftOpeningState.opened);
    elements.giftOpeningBox.dataset.wrap = gift && gift.wrap ? gift.wrap : "cranberry";
    elements.giftOpeningBox.classList.toggle("hidden", isSummary);
    elements.giftOpeningMessage.classList.toggle("hidden", isSummary || !giftOpeningState.opened);
    elements.giftSenderList.classList.toggle("hidden", !isSummary);
    elements.giftSenderList.replaceChildren();

    if (isSummary) {
      gifts.forEach(function (item) {
        var sender = document.createElement("li");
        sender.textContent = safeText(item.senderName, "Someone special");
        elements.giftSenderList.appendChild(sender);
      });
      elements.giftOpeningAction.textContent = "Close";
      return;
    }

    if (giftOpeningState.opened) {
      elements.giftOpeningSender.textContent = "From " + safeText(gift.senderName, "someone special");
      elements.giftOpeningNote.textContent = safeText(gift.message, "A little Christmas love, just for you.");
      elements.giftOpeningAction.textContent = giftOpeningState.index === gifts.length - 1
        ? "See everyone who sent a gift"
        : "Next gift";
    } else {
      elements.giftOpeningAction.textContent = "Unwrap gift " + (giftOpeningState.index + 1);
    }
  }

  function openGiftReveal(gifts, openedCount) {
    var startIndex = Math.min(gifts.length, Math.max(0, Number.isInteger(openedCount) ? openedCount : 0));
    giftOpeningState = {
      gifts: gifts.slice(),
      index: startIndex,
      opened: false,
      summary: startIndex === gifts.length
    };
    elements.giftOpeningOverlay.classList.remove("hidden");
    elements.giftOpeningOverlay.setAttribute("aria-hidden", "false");
    elements.stepNumberCurrent.textContent = "03";
    renderGiftReveal();
    elements.giftOpeningAction.focus();
  }

  function closeGiftReveal() {
    elements.giftOpeningOverlay.classList.add("hidden");
    elements.giftOpeningOverlay.setAttribute("aria-hidden", "true");
    elements.openGiftsButton.focus();
    elements.stepNumberCurrent.textContent = "02";
  }

  function markGiftListOpened() {
    var treeId = currentTree && currentTree.id;
    if (!treeId) return;
    var saved = saveOpenedGiftCount(treeId, giftOpeningState.gifts.length);
    elements.openGiftsButton.disabled = false;
    elements.openGiftsButton.textContent = "View sender names";
    if (saved) updateOpenGiftsButton(currentTree);
  }

  function advanceGiftReveal() {
    if (giftOpeningState.summary) {
      closeGiftReveal();
      return;
    }
    if (!giftOpeningState.opened) {
      giftOpeningState.opened = true;
      if (giftOpeningState.index === giftOpeningState.gifts.length - 1) {
        markGiftListOpened();
      }
    } else if (giftOpeningState.index < giftOpeningState.gifts.length - 1) {
      giftOpeningState.index += 1;
      giftOpeningState.opened = false;
    } else {
      giftOpeningState.summary = true;
    }
    renderGiftReveal();
  }

  async function openGifts() {
    if (!currentTree || !isOwnerView) return;
    var gifts;
    if (isCloudMode()) {
      try {
        currentTree = await callRpc("evergreen_owner_tree", {
          p_id: currentTree.id,
          p_owner_key: currentOwnerCode
        });
        renderTree(currentTree);
        if (!currentTree.notesRevealed) {
          showToast("Your gifts are waiting to be opened on December 25.");
          return;
        }
        gifts = currentTree.gifts || [];
      } catch (error) {
        showToast("Couldn't load your gifts: " + error.message);
        return;
      }
    } else {
      gifts = currentTree.gifts || [];
    }
    if (!gifts.length) {
      showToast("Your tree is still waiting for its first little gift.");
      return;
    }
    if (!isCloudMode() && !isChristmasDay()) {
      showToast("Your gifts are waiting to be opened on December 25.");
      return;
    }

    updateOpenGiftsButton(currentTree);
    openGiftReveal(gifts, getOpenedGiftCount(currentTree.id));
  }

  function showOwnerView(tree, ownerCode) {
    isOwnerView = true;
    currentOwnerCode = ownerCode || null;
    renderTree(tree);
    setView("owner");
    elements.shareUrl.textContent = makeShareUrl(tree.id);
    updateOpenGiftsButton(tree);
    elements.ownerId.textContent = tree.id;
    elements.ownerIdHelp.textContent = isCloudMode()
      ? "Use this ID together with your private recovery code to restore your tree."
      : "Keep this ID safe to find your tree again on this device.";
    elements.ownerCodeBox.classList.toggle("hidden", !isCloudMode());
    elements.ownerCodeValue.textContent = isCloudMode() ? currentOwnerCode : "";
  }

  async function loadInitialView() {
    var treeId = getTreeIdFromUrl();
    if (isCloudMode()) {
      if (!supabaseClient) {
        setView("create");
        return;
      }
      var savedOwnerId = getSavedOwnerId();
      if (treeId) {
        var savedCode = savedOwnerId === treeId ? getOwnerCode(treeId) : null;
        if (savedCode) {
          try {
            var ownerTree = await callRpc("evergreen_owner_tree", {
              p_id: treeId,
              p_owner_key: savedCode
            });
            showOwnerView(ownerTree, savedCode);
            return;
          } catch (error) {
            showToast("Couldn't restore owner access: " + error.message);
          }
        }
        try {
          var publicTree = await callRpc("evergreen_public_tree", { p_id: treeId });
          isOwnerView = false;
          currentOwnerCode = null;
          renderTree(publicTree);
          setView("gift");
          elements.recipientMessage.textContent = "A little surprise for " + safeText(publicTree.ownerName, "someone special") + ".";
        } catch (error) {
          setView("empty");
          showToast("Couldn't load this tree: " + error.message);
        }
        return;
      }

      if (savedOwnerId) {
        var ownerCode = getOwnerCode(savedOwnerId);
        if (ownerCode) {
          try {
            var savedTree = await callRpc("evergreen_owner_tree", {
              p_id: savedOwnerId,
              p_owner_key: ownerCode
            });
            showOwnerView(savedTree, ownerCode);
            return;
          } catch (error) {
            showToast("Couldn't restore your saved tree: " + error.message);
          }
        }
      }
      setView("create");
      return;
    }

    var trees = readTrees();
    if (treeId) {
      var sharedTree = trees[treeId];
      if (sharedTree) {
        var localOwnerId = getSavedOwnerId();
        isOwnerView = localOwnerId === treeId;
        currentOwnerCode = null;
        if (isOwnerView) {
          showOwnerView(sharedTree);
        } else {
          renderTree(sharedTree);
          setView("gift");
          elements.recipientMessage.textContent = "A little surprise for " + safeText(sharedTree.ownerName, "someone special") + ".";
        }
      } else {
        setView("empty");
      }
      return;
    }

    var savedLocalOwnerId = getSavedOwnerId();
    if (savedLocalOwnerId && trees[savedLocalOwnerId]) {
      showOwnerView(trees[savedLocalOwnerId]);
    } else {
      setView("create");
    }
  }

  function init() {
    var config = window.EVERGREEN_SUPABASE || {};
    cloudConfigured = Boolean(config.url || config.anonKey);
    if (config.url && config.anonKey && window.supabase && typeof window.supabase.createClient === "function") {
      try {
        supabaseClient = window.supabase.createClient(config.url, config.anonKey);
      } catch (error) {
        showToast("Supabase settings are invalid. Check supabase-config.js.");
      }
    } else if (cloudConfigured) {
      showToast("Supabase is not ready. Check the URL, public key, and internet connection.");
    }
    setBackendNotice();

    addCylinderPreview(elements.giftPreviewBox);
    addGiftSurfaceDecorations(elements.giftPreviewBox);
    var stageGiftBox = elements.giftPreviewBox.cloneNode(true);
    stageGiftBox.id = "tree-gift-box";
    stageGiftBox.classList.add("tree-gift-box");
    stageGiftBox.querySelectorAll("[id]").forEach(function (element) {
      element.removeAttribute("id");
    });
    elements.stageGiftBox.replaceWith(stageGiftBox);
    elements.stageGiftBox = stageGiftBox;
    stageGiftBox.addEventListener("pointerdown", function (event) {
      if (event.button !== undefined && event.button !== 0) return;
      stageGiftBox.dataset.dragging = "true";
      stageGiftBox.dataset.pointerX = String(event.clientX);
      stageGiftBox.dataset.pointerY = String(event.clientY);
      stageGiftBox.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    stageGiftBox.addEventListener("pointermove", function (event) {
      if (stageGiftBox.dataset.dragging !== "true") return;
      var rotationX = Number(stageGiftBox.dataset.rotationX || -15);
      var rotationY = Number(stageGiftBox.dataset.rotationY || -27);
      rotationY += (event.clientX - Number(stageGiftBox.dataset.pointerX)) * 0.8;
      rotationX = Math.max(-55, Math.min(25, rotationX + (event.clientY - Number(stageGiftBox.dataset.pointerY)) * 0.45));
      stageGiftBox.dataset.pointerX = String(event.clientX);
      stageGiftBox.dataset.pointerY = String(event.clientY);
      stageGiftBox.dataset.rotationX = String(rotationX);
      stageGiftBox.dataset.rotationY = String(rotationY);
      stageGiftBox.style.transform = "translate(-50%, -39%) rotateX(" + rotationX + "deg) rotateY(" + rotationY + "deg) scale(var(--gift-preview-scale, .48)) scale3d(var(--gift-shape-x, 1), var(--gift-shape-y, 1), var(--gift-shape-z, 1))";
    });
    stageGiftBox.addEventListener("pointerup", function () {
      stageGiftBox.dataset.dragging = "false";
    });
    stageGiftBox.addEventListener("pointercancel", function () {
      stageGiftBox.dataset.dragging = "false";
    });
    stageGiftBox.addEventListener("keydown", function (event) {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      var rotationX = Number(stageGiftBox.dataset.rotationX || -15);
      var rotationY = Number(stageGiftBox.dataset.rotationY || -27);
      if (event.key === "ArrowLeft") rotationY -= 18;
      if (event.key === "ArrowRight") rotationY += 18;
      if (event.key === "ArrowUp") rotationX = Math.max(-55, rotationX - 10);
      if (event.key === "ArrowDown") rotationX = Math.min(25, rotationX + 10);
      stageGiftBox.dataset.rotationX = String(rotationX);
      stageGiftBox.dataset.rotationY = String(rotationY);
      stageGiftBox.style.transform = "translate(-50%, -39%) rotateX(" + rotationX + "deg) rotateY(" + rotationY + "deg) scale(var(--gift-preview-scale, .48)) scale3d(var(--gift-shape-x, 1), var(--gift-shape-y, 1), var(--gift-shape-z, 1))";
    });

    if (window.EvergreenTree3D) {
      try {
        treeViewer = window.EvergreenTree3D.create(elements.stage, selectedTheme);
      } catch (error) {
        showToast("The 3D preview couldn't start. Showing a simple tree instead.");
      }
    } else {
      showToast("The 3D preview needs an internet connection. Showing a simple tree instead.");
    }

    document.getElementById("reset-tree-view").addEventListener("click", function () {
      if (treeViewer) treeViewer.reset();
    });

    var fullscreenTreeButton = document.getElementById("fullscreen-tree");
    function updateFullscreenButton() {
      var isFullscreen = document.fullscreenElement === elements.stage;
      fullscreenTreeButton.textContent = isFullscreen ? "×" : "⛶";
      fullscreenTreeButton.setAttribute("aria-label", isFullscreen ? "Exit full screen tree" : "View tree full screen");
      fullscreenTreeButton.title = isFullscreen ? "Exit full screen" : "View full screen to capture a tree status";
    }
    fullscreenTreeButton.addEventListener("click", function () {
      var request = null;
      if (document.fullscreenElement === elements.stage) {
        request = document.exitFullscreen ? document.exitFullscreen() : null;
      } else if (elements.stage.requestFullscreen) {
        request = elements.stage.requestFullscreen();
      }
      if (!request) {
        showToast("Full screen isn't available in this browser.");
        return;
      }
      request.catch(function () {
        showToast("Couldn't open the tree in full screen.");
      });
    });
    document.addEventListener("fullscreenchange", updateFullscreenButton);

    elements.giftStepNext.addEventListener("click", function () {
      if (currentGiftStep === 1 && !document.getElementById("sender-name").reportValidity()) return;
      setGiftStep(currentGiftStep + 1);
    });
    elements.giftStepBack.addEventListener("click", function () {
      setGiftStep(currentGiftStep - 1);
    });

    document.querySelectorAll(".theme-choice").forEach(function (button) {
      button.addEventListener("click", function () {
        setTheme(button.dataset.theme);
      });
    });

    document.querySelectorAll(".tree-decoration").forEach(function (input) {
      input.addEventListener("change", function () {
        if (treeViewer) treeViewer.setDecorations(getDecorationOptions(".tree-decoration", DEFAULT_TREE_DECORATIONS));
      });
    });

    document.querySelectorAll(".wrap-choice").forEach(function (button) {
      button.addEventListener("click", function () {
        selectWrap(button.dataset.wrap);
        updateGiftBoxPreview();
        if (!elements.giftTools.classList.contains("hidden")) elements.stageGiftPreview.classList.remove("hidden");
      });
    });

    document.querySelectorAll(".gift-shape-choice").forEach(function (button) {
      button.addEventListener("click", function () {
        selectGiftShape(button.dataset.shape);
        if (!elements.giftTools.classList.contains("hidden")) elements.stageGiftPreview.classList.remove("hidden");
      });
    });

    document.querySelectorAll(".gift-decoration").forEach(function (input) {
      input.addEventListener("change", function () {
        updateGiftBoxPreview();
        if (!elements.giftTools.classList.contains("hidden")) elements.stageGiftPreview.classList.remove("hidden");
      });
    });

    document.getElementById("preview-gift-box").addEventListener("click", function () {
      openGiftBoxPreview(document.activeElement);
    });

    document.getElementById("preview-tree-gift").addEventListener("click", function (event) {
      var gift = currentTree && Array.isArray(currentTree.gifts) ? currentTree.gifts[0] : null;
      if (gift) {
        selectWrap(gift.wrap);
        setGiftDecorationOptions(gift.decorations);
        selectGiftShape(getGiftShape(gift.decorations));
      }
      openGiftBoxPreview(event.currentTarget);
    });

    elements.previewOpenButton.addEventListener("click", function () {
      var isOpen = elements.giftPreviewScene.classList.toggle("is-open");
      elements.previewOpenButton.setAttribute("aria-expanded", String(isOpen));
      elements.previewOpenButton.querySelector("span").textContent = isOpen ? "Close the gift box" : "Open the gift box";
    });

    document.getElementById("close-gift-preview").addEventListener("click", closeGiftBoxPreview);
    document.getElementById("close-gift-opening").addEventListener("click", closeGiftReveal);
    elements.giftOpeningAction.addEventListener("click", advanceGiftReveal);
    elements.giftPreviewOverlay.addEventListener("click", function (event) {
      if (event.target === elements.giftPreviewOverlay) closeGiftBoxPreview();
    });
    elements.giftOpeningOverlay.addEventListener("click", function (event) {
      if (event.target === elements.giftOpeningOverlay) closeGiftReveal();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !elements.giftPreviewOverlay.classList.contains("hidden")) {
        closeGiftBoxPreview();
      }
      if (event.key === "Escape" && !elements.giftOpeningOverlay.classList.contains("hidden")) {
        closeGiftReveal();
      }
    });

    elements.treeForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      var ownerName = document.getElementById("owner-name").value.trim();
      var treeName = document.getElementById("tree-name").value.trim();
      if (!ownerName) {
        document.getElementById("owner-name").focus();
        return;
      }

      if (editingTreeId && currentTree) {
        var updatedTree = Object.assign({}, currentTree, {
          ownerName: ownerName,
          treeName: treeName,
          theme: selectedTheme,
          decorations: getDecorationOptions(".tree-decoration", DEFAULT_TREE_DECORATIONS)
        });
        if (isCloudMode()) {
          try {
            updatedTree = await callRpc("evergreen_update_tree", {
              p_id: updatedTree.id,
              p_owner_key: currentOwnerCode,
              p_owner_name: updatedTree.ownerName,
              p_tree_name: updatedTree.treeName,
              p_theme: updatedTree.theme,
              p_decorations: updatedTree.decorations
            });
          } catch (error) {
            showToast("Couldn't update your tree: " + error.message);
            return;
          }
        } else {
          var existingTrees = readTrees();
          existingTrees[updatedTree.id] = updatedTree;
          if (!saveTrees(existingTrees)) return;
        }
        editingTreeId = null;
        document.getElementById("create-tree").querySelector("span").textContent = "Create my tree";
        showOwnerView(updatedTree, currentOwnerCode);
        showToast("Your tree has been updated.");
        return;
      }

      var tree = {
        id: makeId(),
        ownerName: ownerName,
        treeName: treeName,
        theme: selectedTheme,
        decorations: getDecorationOptions(".tree-decoration", DEFAULT_TREE_DECORATIONS),
        gifts: [],
        createdAt: new Date().toISOString()
      };
      if (isCloudMode()) {
        var ownerCode;
        try {
          ownerCode = createOwnerCode();
          await callRpc("evergreen_create_tree", {
            p_id: tree.id,
            p_owner_key: ownerCode,
            p_owner_name: tree.ownerName,
            p_tree_name: tree.treeName,
            p_theme: tree.theme,
            p_decorations: tree.decorations
          });
        } catch (error) {
          showToast("Couldn't create your online tree: " + error.message);
          return;
        }
        currentOwnerCode = ownerCode;
        var savedOwnerCode = true;
        try {
          saveOwnerAccess(tree.id, ownerCode);
        } catch (error) {
          savedOwnerCode = false;
        }
        var onlineUrl = new URL(window.location.href);
        onlineUrl.search = "";
        window.history.replaceState({}, "", onlineUrl.toString());
        showOwnerView(tree, ownerCode);
        showToast(savedOwnerCode
          ? "Your online tree is ready. Save the private recovery code shown below."
          : "Tree created. Save the private recovery code now; it couldn't be saved in this browser.");
        return;
      }

      var trees = readTrees();
      trees[tree.id] = tree;
      if (!saveTrees(trees)) return;
      try {
        localStorage.setItem(OWNER_KEY, tree.id);
      } catch (error) {
        showToast("Tree saved, but this browser couldn't save your return ID.");
      }
      var url = new URL(window.location.href);
      url.search = "";
      window.history.replaceState({}, "", url.toString());
      showOwnerView(tree);
      showToast("Your little Christmas tree is ready.");
    });

    document.getElementById("copy-link").addEventListener("click", function () {
      var link = elements.shareUrl.textContent;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(link).then(function () {
          showToast("Tree link copied. Share a little Christmas magic!");
        }).catch(function () {
          showToast("Couldn't copy automatically. Select and copy the tree link.");
        });
      } else {
        showToast("Copy your tree link from the box above.");
      }
    });

    document.getElementById("share-tree").addEventListener("click", function () {
      var link = elements.shareUrl.textContent;
      if (navigator.share) {
        navigator.share({ title: "A little Christmas surprise for you", text: "Leave a little gift under my Christmas tree.", url: link }).catch(function (error) {
          if (error.name !== "AbortError") showToast("Couldn't open the share menu. Copy the tree link instead.");
        });
      } else if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(link).then(function () {
          showToast("Tree link copied. Send it to someone you love.");
        }).catch(function () {
          showToast("Couldn't copy automatically. Use the Copy button instead.");
        });
      } else {
        showToast("Use the Copy button to share your tree link.");
      }
    });

    document.getElementById("edit-tree").addEventListener("click", function () {
      if (!currentTree) return;
      document.getElementById("owner-name").value = currentTree.ownerName;
      document.getElementById("tree-name").value = currentTree.treeName || "";
      setTheme(currentTree.theme);
      applyTreeDecorations(currentTree.decorations);
      editingTreeId = currentTree.id;
      setView("create");
      document.getElementById("create-tree").querySelector("span").textContent = "Save my changes";
    });

    elements.restoreForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      var treeId = document.getElementById("restore-id").value.trim().toUpperCase();
      if (isCloudMode()) {
        var ownerCode = elements.restoreOwnerCode.value.trim().toLowerCase();
        try {
          var onlineTree = await callRpc("evergreen_owner_tree", {
            p_id: treeId,
            p_owner_key: ownerCode
          });
          currentOwnerCode = ownerCode;
          try {
            saveOwnerAccess(treeId, ownerCode);
          } catch (error) {
            showToast("Tree restored, but its recovery code couldn't be saved in this browser.");
          }
          var onlineUrl = new URL(window.location.href);
          onlineUrl.search = "";
          window.history.replaceState({}, "", onlineUrl.toString());
          showOwnerView(onlineTree, ownerCode);
        } catch (error) {
          showToast("Couldn't restore your tree: " + error.message);
        }
        return;
      }

      var tree = readTrees()[treeId];
      if (!tree) {
        showToast("We couldn't find that tree on this device. Check the ID and try again.");
        return;
      }
      try {
        localStorage.setItem(OWNER_KEY, treeId);
      } catch (error) {
        showToast("Your tree was found, but this browser couldn't save the return ID.");
      }
      var url = new URL(window.location.href);
      url.search = "";
      window.history.replaceState({}, "", url.toString());
      showOwnerView(tree);
    });

    document.getElementById("copy-owner-code").addEventListener("click", function () {
      if (!currentOwnerCode) return;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(currentOwnerCode).then(function () {
          showToast("Private recovery code copied. Keep it safe and don't share it.");
        }).catch(function () {
          showToast("Couldn't copy automatically. Select and copy the recovery code.");
        });
      } else {
        showToast("Select and copy your private recovery code.");
      }
    });

    document.getElementById("create-own-tree").addEventListener("click", function () {
      currentTree = null;
      isOwnerView = false;
      currentOwnerCode = null;
      editingTreeId = null;
      selectedTheme = "forest";
      document.getElementById("owner-name").value = "";
      document.getElementById("tree-name").value = "";
      document.getElementById("create-tree").querySelector("span").textContent = "Create my tree";
      setTheme("forest");
      applyTreeDecorations(DEFAULT_TREE_DECORATIONS);
      renderGifts([]);
      elements.caption.textContent = "a little wonder, just for you";
      setView("create");
      document.getElementById("owner-name").focus();
    });

    document.getElementById("gift-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!currentTree || isOwnerView) return;
      if (currentGiftStep !== 3) {
        if (currentGiftStep === 1 && !document.getElementById("sender-name").reportValidity()) return;
        setGiftStep(currentGiftStep + 1);
        return;
      }
      if (giftSubmittedThisVisit) {
        showToast("You've already left a gift on this visit. Refresh this page if you'd like to leave another.");
        return;
      }
      if (giftSubmitting) return;
      var senderName = document.getElementById("sender-name").value.trim();
      if (!senderName) {
        setGiftStep(1);
        document.getElementById("sender-name").focus();
        return;
      }
      var gift = {
        senderName: senderName,
        message: document.getElementById("gift-note").value.trim(),
        wrap: selectedWrap,
        decorations: getGiftDecorationOptions(),
        createdAt: new Date().toISOString()
      };
      giftSubmitting = true;
      elements.giftSubmit.disabled = true;
      elements.giftSubmit.querySelector("span").textContent = "Tucking it under the tree...";
      if (isCloudMode()) {
        var savedGift;
        try {
          savedGift = await callRpc("evergreen_leave_gift", {
            p_tree_id: currentTree.id,
            p_sender_name: gift.senderName,
            p_message: gift.message,
            p_wrap: gift.wrap,
            p_decorations: gift.decorations
          });
        } catch (error) {
          giftSubmitting = false;
          elements.giftSubmit.disabled = false;
          elements.giftSubmit.querySelector("span").textContent = "Leave a little surprise";
          showToast("Couldn't leave your gift: " + error.message);
          return;
        }
        if (!Array.isArray(currentTree.gifts)) currentTree.gifts = [];
        currentTree.gifts.push({
          wrap: gift.wrap,
          decorations: gift.decorations,
          createdAt: savedGift && savedGift.createdAt ? savedGift.createdAt : gift.createdAt
        });
        renderGifts(currentTree.gifts);
      } else {
        var trees = readTrees();
        var tree = trees[currentTree.id];
        if (!tree) {
          giftSubmitting = false;
          elements.giftSubmit.disabled = false;
          elements.giftSubmit.querySelector("span").textContent = "Leave a little surprise";
          showToast("This tree is no longer saved in this browser.");
          return;
        }
        if (!Array.isArray(tree.gifts)) tree.gifts = [];
        tree.gifts.push(gift);
        if (!saveTrees(trees)) {
          giftSubmitting = false;
          elements.giftSubmit.disabled = false;
          elements.giftSubmit.querySelector("span").textContent = "Leave a little surprise";
          return;
        }
        currentTree = tree;
        renderGifts(tree.gifts);
      }
      giftSubmitting = false;
      giftSubmittedThisVisit = true;
      document.querySelectorAll("#gift-form input, #gift-form textarea, #gift-form button").forEach(function (control) {
        control.disabled = true;
      });
      setGiftStep(3);
      elements.giftSubmit.querySelector("span").textContent = "Your gift is under the tree";
      elements.stageGiftPreview.classList.add("hidden");
      showToast("Your gift is tucked under the tree. Refresh this page if you'd like to leave another.");
    });

    var openGiftsButton = document.getElementById("open-gifts");
    openGiftsButton.addEventListener("click", openGifts);
    openGiftsButton.disabled = !isChristmasDay();
    openGiftsButton.textContent = isChristmasDay() ? "Open your Christmas gifts" : "Gifts are wrapped until December 25";

    loadInitialView();
  }

  init();
}());
