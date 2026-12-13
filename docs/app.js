const state = {
  items: [],
  staticMode: false,
  ageGroup: "all",
  wearStyle: "all",
  category: "all",
  color: "all",
  status: "all",
  search: "",
  favoritesOnly: false,
  selectedFileData: null,
  selectedFileName: "",
};

const WEAR_STYLES = [
  { value: "all", label: "All Styles" },
  { value: "Comfort Wear", label: "Comfort Wear" },
  { value: "Sleep Wear", label: "Sleep Wear" },
  { value: "Stylish Wear", label: "Stylish Wear" },
  { value: "Ethnic Wear", label: "Ethnic Wear" },
];

const COLOR_HEX = {
  white: "#ffffff",
  cream: "#f5ebd6",
  pink: "#f4a7b9",
  blue: "#7cb3e8",
  yellow: "#f6d56e",
  green: "#7bc496",
  mint: "#9be0c8",
  peach: "#f7b59a",
  orange: "#f39c58",
  red: "#e05a5a",
  purple: "#b39ddb",
  grey: "#9aa0aa",
  gray: "#9aa0aa",
  brown: "#a67b5b",
  black: "#2d3142",
  multi: "linear-gradient(135deg, #f4a7b9, #f6d56e, #7cb3e8)",
};

const AGE_LABELS = {
  all: "All Sizes",
  "0-3": "0-3 Months",
  "3-6": "3-6 Months",
  "6-12": "6-12 Months",
  "12-18": "12-18 Months",
  "18-24": "18-24 Months",
};

const el = {
  grid: document.getElementById("wardrobeGrid"),
  emptyState: document.getElementById("emptyState"),
  resultsMeta: document.getElementById("resultsMeta"),
  ageTabs: document.getElementById("ageTabs"),
  styleTabs: document.getElementById("styleTabs"),
  searchInput: document.getElementById("searchInput"),
  categoryFilter: document.getElementById("categoryFilter"),
  colorFilter: document.getElementById("colorFilter"),
  statusFilter: document.getElementById("statusFilter"),
  favFilterBtn: document.getElementById("favFilterBtn"),
  statTotal: document.getElementById("statTotal"),
  statReady: document.getElementById("statReady"),
  statLaundry: document.getElementById("statLaundry"),
  statFavs: document.getElementById("statFavs"),
  addModal: document.getElementById("addModal"),
  detailModal: document.getElementById("detailModal"),
  addForm: document.getElementById("addForm"),
  editForm: document.getElementById("editForm"),
  dropzone: document.getElementById("dropzone"),
  photoInput: document.getElementById("photoInput"),
  dropzonePlaceholder: document.getElementById("dropzonePlaceholder"),
  addPreview: document.getElementById("addPreview"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add("hidden");
  }, 2600);
}

// IndexedDB helper for static GitHub Pages mode
const IDB_NAME = "BabyWardrobeDB";
const IDB_STORE = "items";

function openWardrobeDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll() {
  const db = await openWardrobeDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(item) {
  const db = await openWardrobeDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(item);
    tx.oncomplete = () => resolve(item);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbPutMany(items) {
  const db = await openWardrobeDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    const store = tx.objectStore(IDB_STORE);
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(id) {
  const db = await openWardrobeDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function api(url, options = {}) {
  if (!state.staticMode) {
    const res = await fetch(`.${url}`, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Request failed");
    }
    return data;
  }

  // Static GitHub Pages mode (IndexedDB persistence)
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};

  if (url === "/api/items" && method === "POST") {
    const newItem = {
      id: Math.random().toString(36).slice(2, 12),
      name: (body.name || "").trim() || `${body.ageGroup || "0-3"}M Outfit`,
      ageGroup: body.ageGroup || "0-3",
      category: body.category || "Outfit",
      wearStyle: body.wearStyle || "Comfort Wear",
      color: (body.color || "").trim(),
      season: body.season || "All Season",
      status: body.status || "In Wardrobe",
      favorite: false,
      notes: (body.notes || "").trim(),
      image: body.imageData,
      createdAt: new Date().toISOString(),
    };
    await idbPut(newItem);
    return { item: newItem };
  }

  if (url.startsWith("/api/items/") && method === "PATCH") {
    const id = url.split("/api/items/")[1];
    const existing = state.items.find((i) => i.id === id);
    if (!existing) throw new Error("Item not found");
    const updated = { ...existing };
    for (const f of ["name", "ageGroup", "category", "wearStyle", "color", "season", "status", "notes"]) {
      if (body[f] !== undefined) updated[f] = String(body[f]).trim();
    }
    if (body.favorite !== undefined) updated.favorite = Boolean(body.favorite);
    if (body.imageData) {
      updated.image = body.imageData;
      updated.updatedAt = new Date().toISOString();
    }
    await idbPut(updated);
    return { item: updated };
  }

  if (url.startsWith("/api/items/") && method === "DELETE") {
    const id = url.split("/api/items/")[1];
    await idbDelete(id);
    return { deleted: id };
  }

  if (url === "/api/sync" && method === "POST") {
    const res = await fetch("./data/wardrobe.json");
    const baseItems = await res.json();
    const existingIds = new Set(state.items.map((i) => i.id));
    const missing = baseItems.filter((i) => !existingIds.has(i.id));
    if (missing.length > 0) await idbPutMany(missing);
    const all = await idbGetAll();
    all.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return { items: all };
  }

  throw new Error("Unsupported operation");
}

function imageSrc(item) {
  if (!item.image) return "";
  if (item.image.startsWith("data:") || item.image.startsWith("http")) {
    return item.image;
  }
  const rel = item.image.startsWith("/") ? `.${item.image}` : item.image;
  return item.updatedAt ? `${rel}?v=${encodeURIComponent(item.updatedAt)}` : rel;
}

function rotateImageSrc(src, degrees) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const rad = (degrees * Math.PI) / 180;
      const swap = Math.abs(degrees) % 180 === 90;
      canvas.width = swap ? img.naturalHeight : img.naturalWidth;
      canvas.height = swap ? img.naturalWidth : img.naturalHeight;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      resolve(canvas.toDataURL("image/jpeg", 0.92));
    };
    img.onerror = () => reject(new Error("Could not load image for rotation."));
    img.src = src;
  });
}

function formatAgeLabel(age) {
  return AGE_LABELS[age] || `${age} Months`;
}

function statusClass(status) {
  if (status === "In Laundry") return "tag-status-laundry";
  if (status === "Outgrown") return "tag-status-outgrown";
  return "tag-status-wardrobe";
}

function getFilteredItems() {
  const q = state.search.trim().toLowerCase();
  return state.items.filter((item) => {
    if (state.ageGroup !== "all" && item.ageGroup !== state.ageGroup) return false;
    if (state.wearStyle !== "all" && item.wearStyle !== state.wearStyle) return false;
    if (state.category !== "all" && item.category !== state.category) return false;
    if (state.color !== "all" && (item.color || "").toLowerCase() !== state.color.toLowerCase()) return false;
    if (state.status !== "all" && item.status !== state.status) return false;
    if (state.favoritesOnly && !item.favorite) return false;
    if (q) {
      const hay = [item.name, item.color, item.category, item.wearStyle, item.season, item.notes, item.ageGroup]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderStats() {
  const total = state.items.length;
  const ready = state.items.filter((i) => i.status === "In Wardrobe").length;
  const laundry = state.items.filter((i) => i.status === "In Laundry").length;
  const favs = state.items.filter((i) => i.favorite).length;

  el.statTotal.textContent = total;
  el.statReady.textContent = ready;
  el.statLaundry.textContent = laundry;
  el.statFavs.textContent = favs;
}

function renderAgeTabs() {
  const counts = { all: state.items.length };
  for (const item of state.items) {
    counts[item.ageGroup] = (counts[item.ageGroup] || 0) + 1;
  }

  const orderedAges = ["all", "0-3", "3-6", "6-12", "12-18", "18-24"];
  for (const ag of Object.keys(counts)) {
    if (!orderedAges.includes(ag)) orderedAges.push(ag);
  }

  el.ageTabs.innerHTML = "";
  for (const ag of orderedAges) {
    const count = counts[ag] || 0;
    if (ag !== "all" && count === 0 && !["0-3", "3-6", "6-12"].includes(ag)) {
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `age-tab${state.ageGroup === ag ? " active" : ""}`;
    btn.innerHTML = `<span>${formatAgeLabel(ag)}</span><span class="age-count">${count}</span>`;
    btn.addEventListener("click", () => {
      state.ageGroup = ag;
      renderAll();
    });
    el.ageTabs.appendChild(btn);
  }
}

function renderGrid() {
  const filtered = getFilteredItems();
  el.resultsMeta.textContent = `Showing ${filtered.length} of ${state.items.length} items`;

  el.grid.innerHTML = "";
  if (filtered.length === 0) {
    el.emptyState.classList.remove("hidden");
    return;
  }
  el.emptyState.classList.add("hidden");

  const fragment = document.createDocumentFragment();
  for (const item of filtered) {
    const card = document.createElement("article");
    card.className = "cloth-card";
    card.addEventListener("click", () => openDetailModal(item));

    const media = document.createElement("div");
    media.className = "card-media";

    const img = document.createElement("img");
    img.src = imageSrc(item);
    img.alt = item.name;
    img.loading = "lazy";

    const ageBadge = document.createElement("span");
    ageBadge.className = "age-badge";
    ageBadge.textContent = `${item.ageGroup}M`;

    const favBtn = document.createElement("button");
    favBtn.type = "button";
    favBtn.className = `fav-btn${item.favorite ? " active" : ""}`;
    favBtn.title = item.favorite ? "Remove from favorites" : "Add to favorites";
    favBtn.textContent = item.favorite ? "♥" : "♡";
    favBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await toggleFavorite(item);
    });

    media.append(img, ageBadge, favBtn);

    const body = document.createElement("div");
    body.className = "card-body";

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = item.name;

    const tags = document.createElement("div");
    tags.className = "card-tags";

    const statusTag = document.createElement("span");
    statusTag.className = `tag ${statusClass(item.status)}`;
    statusTag.textContent = item.status || "In Wardrobe";
    tags.appendChild(statusTag);

    if (item.category) {
      const catTag = document.createElement("span");
      catTag.className = "tag";
      catTag.textContent = item.category;
      tags.appendChild(catTag);
    }

    if (item.wearStyle) {
      const styleTag = document.createElement("span");
      styleTag.className = "tag tag-style";
      styleTag.textContent = item.wearStyle;
      tags.appendChild(styleTag);
    }

    if (item.color) {
      const colorTag = document.createElement("span");
      colorTag.className = "tag";
      const dot = document.createElement("span");
      dot.className = "color-dot";
      const swatch = COLOR_HEX[item.color.trim().toLowerCase()];
      if (swatch) dot.style.background = swatch;
      colorTag.append(dot, document.createTextNode(item.color));
      tags.appendChild(colorTag);
    }

    body.append(title, tags);
    card.append(media, body);
    fragment.appendChild(card);
  }

  el.grid.appendChild(fragment);
}

function renderFilterOptions() {
  const catCounts = {};
  const colorCounts = {};
  for (const item of state.items) {
    if (item.category) catCounts[item.category] = (catCounts[item.category] || 0) + 1;
    if (item.color) colorCounts[item.color] = (colorCounts[item.color] || 0) + 1;
  }

  const prevCat = state.category;
  const baseCats = [
    "Outfit",
    "Onesie / Bodysuit",
    "Romper",
    "Dress",
    "Top / Tee",
    "Bottoms",
    "Sleepwear",
    "Outerwear",
    "Accessories",
  ];
  el.categoryFilter.innerHTML = `<option value="all">All Types (${state.items.length})</option>`;
  for (const cat of baseCats) {
    const count = catCounts[cat] || 0;
    if (count > 0) {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = `${cat} (${count})`;
      el.categoryFilter.appendChild(opt);
    }
  }
  el.categoryFilter.value = prevCat;

  const prevColor = state.color;
  el.colorFilter.innerHTML = `<option value="all">All Colors</option>`;
  Object.keys(colorCounts)
    .sort((a, b) => colorCounts[b] - colorCounts[a] || a.localeCompare(b))
    .forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col;
      opt.textContent = `${col} (${colorCounts[col]})`;
      el.colorFilter.appendChild(opt);
    });
  el.colorFilter.value = prevColor;
}

function renderStyleTabs() {
  const counts = { all: state.items.length };
  for (const item of state.items) {
    if (item.wearStyle) {
      counts[item.wearStyle] = (counts[item.wearStyle] || 0) + 1;
    }
  }

  el.styleTabs.innerHTML = "";
  for (const st of WEAR_STYLES) {
    const count = counts[st.value] || 0;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `style-tab${state.wearStyle === st.value ? " active" : ""}`;
    btn.innerHTML = `<span>${st.label}</span><span class="age-count">${count}</span>`;
    btn.addEventListener("click", () => {
      state.wearStyle = st.value;
      renderAll();
    });
    el.styleTabs.appendChild(btn);
  }
}

function renderAll() {
  renderStats();
  renderAgeTabs();
  renderStyleTabs();
  renderFilterOptions();
  renderGrid();
}

async function loadItems() {
  try {
    const res = await fetch("./api/items");
    if (res.ok) {
      const data = await res.json();
      state.staticMode = false;
      state.items = data.items || [];
      renderAll();
      return;
    }
  } catch {
    // Fall back to static GitHub Pages mode
  }

  try {
    state.staticMode = true;
    let stored = await idbGetAll();
    if (stored.length === 0) {
      const res = await fetch("./data/wardrobe.json");
      if (!res.ok) throw new Error("Could not load wardrobe.json");
      stored = await res.json();
      await idbPutMany(stored);
    }
    stored.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    state.items = stored;
    renderAll();
  } catch (err) {
    showToast(`Failed to load wardrobe: ${err.message}`);
  }
}

async function toggleFavorite(item) {
  try {
    const { item: updated } = await api(`/api/items/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify({ favorite: !item.favorite }),
    });
    const idx = state.items.findIndex((i) => i.id === item.id);
    if (idx !== -1) state.items[idx] = updated;
    renderAll();
  } catch (err) {
    showToast(err.message);
  }
}

function openModal(modal) {
  modal.classList.remove("hidden");
}

function closeModal(modal) {
  modal.classList.add("hidden");
}

function resetAddForm() {
  el.addForm.reset();
  state.selectedFileData = null;
  state.selectedFileName = "";
  el.addPreview.src = "";
  el.addPreview.classList.add("hidden");
  document.getElementById("addRotateControls").classList.add("hidden");
  el.dropzonePlaceholder.classList.remove("hidden");
  if (state.ageGroup !== "all") {
    document.getElementById("addAge").value = state.ageGroup;
  }
}

function handleSelectedFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Please choose an image file.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.selectedFileData = reader.result;
    state.selectedFileName = file.name;
    el.addPreview.src = reader.result;
    el.addPreview.classList.remove("hidden");
    document.getElementById("addRotateControls").classList.remove("hidden");
    el.dropzonePlaceholder.classList.add("hidden");
  };
  reader.readAsDataURL(file);
}

function openDetailModal(item) {
  document.getElementById("detailImage").src = imageSrc(item);
  document.getElementById("editId").value = item.id;
  document.getElementById("editName").value = item.name || "";
  document.getElementById("editAge").value = item.ageGroup || "0-3";
  document.getElementById("editCategory").value = item.category || "Outfit";
  document.getElementById("editWearStyle").value = item.wearStyle || "Comfort Wear";
  document.getElementById("editColor").value = item.color || "";
  document.getElementById("editSeason").value = item.season || "All Season";
  document.getElementById("editStatus").value = item.status || "In Wardrobe";
  document.getElementById("editFavorite").checked = Boolean(item.favorite);
  document.getElementById("editNotes").value = item.notes || "";
  openModal(el.detailModal);
}

// Event Listeners
document.getElementById("openAddBtn").addEventListener("click", () => {
  resetAddForm();
  openModal(el.addModal);
});

document.getElementById("emptyAddBtn").addEventListener("click", () => {
  resetAddForm();
  openModal(el.addModal);
});

document.getElementById("syncBtn").addEventListener("click", async () => {
  try {
    const data = await api("/api/sync", { method: "POST" });
    state.items = data.items || [];
    renderAll();
    showToast(`Folder synced (${state.items.length} items)`);
  } catch (err) {
    showToast(err.message);
  }
});

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    closeModal(document.getElementById(btn.dataset.close));
  });
});

[el.addModal, el.detailModal].forEach((modal) => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal(modal);
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeModal(el.addModal);
    closeModal(el.detailModal);
  }
});

el.searchInput.addEventListener("input", (e) => {
  state.search = e.target.value;
  renderGrid();
});

el.categoryFilter.addEventListener("change", (e) => {
  state.category = e.target.value;
  renderGrid();
});

el.colorFilter.addEventListener("change", (e) => {
  state.color = e.target.value;
  renderGrid();
});

el.statusFilter.addEventListener("change", (e) => {
  state.status = e.target.value;
  renderGrid();
});

el.favFilterBtn.addEventListener("click", () => {
  state.favoritesOnly = !state.favoritesOnly;
  el.favFilterBtn.classList.toggle("active", state.favoritesOnly);
  el.favFilterBtn.setAttribute("aria-pressed", String(state.favoritesOnly));
  renderGrid();
});

// Dropzone
el.dropzone.addEventListener("click", () => el.photoInput.click());
el.dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    el.photoInput.click();
  }
});

el.photoInput.addEventListener("change", (e) => {
  if (e.target.files[0]) handleSelectedFile(e.target.files[0]);
});

el.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  el.dropzone.classList.add("dragover");
});

el.dropzone.addEventListener("dragleave", () => {
  el.dropzone.classList.remove("dragover");
});

el.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  el.dropzone.classList.remove("dragover");
  if (e.dataTransfer.files[0]) handleSelectedFile(e.dataTransfer.files[0]);
});

// Add Submit
el.addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.selectedFileData) {
    showToast("Please select a clothing photo first.");
    return;
  }

  const submitBtn = document.getElementById("addSubmitBtn");
  submitBtn.disabled = true;
  submitBtn.textContent = "Saving...";

  try {
    const payload = {
      name: document.getElementById("addName").value,
      ageGroup: document.getElementById("addAge").value,
      category: document.getElementById("addCategory").value,
      wearStyle: document.getElementById("addWearStyle").value,
      color: document.getElementById("addColor").value,
      season: document.getElementById("addSeason").value,
      status: document.getElementById("addStatus").value,
      notes: document.getElementById("addNotes").value,
      imageData: state.selectedFileData,
      imageName: state.selectedFileName,
    };
    const { item } = await api("/api/items", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.items.unshift(item);
    closeModal(el.addModal);
    renderAll();
    showToast("Added to baby's wardrobe!");
  } catch (err) {
    showToast(err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Save to Wardrobe";
  }
});

// Edit Submit
el.editForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("editId").value;
  try {
    const payload = {
      name: document.getElementById("editName").value,
      ageGroup: document.getElementById("editAge").value,
      category: document.getElementById("editCategory").value,
      wearStyle: document.getElementById("editWearStyle").value,
      color: document.getElementById("editColor").value,
      season: document.getElementById("editSeason").value,
      status: document.getElementById("editStatus").value,
      favorite: document.getElementById("editFavorite").checked,
      notes: document.getElementById("editNotes").value,
    };
    const { item } = await api(`/api/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    const idx = state.items.findIndex((i) => i.id === id);
    if (idx !== -1) state.items[idx] = item;
    closeModal(el.detailModal);
    renderAll();
    showToast("Changes saved!");
  } catch (err) {
    showToast(err.message);
  }
});

// Delete Item
document.getElementById("deleteItemBtn").addEventListener("click", async () => {
  const id = document.getElementById("editId").value;
  if (!confirm("Remove this item from your baby's wardrobe?")) return;
  try {
    await api(`/api/items/${id}`, { method: "DELETE" });
    state.items = state.items.filter((i) => i.id !== id);
    closeModal(el.detailModal);
    renderAll();
    showToast("Item removed.");
  } catch (err) {
    showToast(err.message);
  }
});

async function rotateAddPreview(degrees) {
  if (!state.selectedFileData) return;
  try {
    const rotated = await rotateImageSrc(state.selectedFileData, degrees);
    state.selectedFileData = rotated;
    el.addPreview.src = rotated;
  } catch (err) {
    showToast(err.message);
  }
}

async function rotateDetailItem(degrees) {
  const id = document.getElementById("editId").value;
  const item = state.items.find((i) => i.id === id);
  if (!item) return;

  const leftBtn = document.getElementById("detailRotateLeftBtn");
  const rightBtn = document.getElementById("detailRotateRightBtn");
  leftBtn.disabled = true;
  rightBtn.disabled = true;

  try {
    const rotated = await rotateImageSrc(imageSrc(item), degrees);
    document.getElementById("detailImage").src = rotated;
    const { item: updated } = await api(`/api/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ imageData: rotated }),
    });
    const idx = state.items.findIndex((i) => i.id === id);
    if (idx !== -1) state.items[idx] = updated;
    document.getElementById("detailImage").src = imageSrc(updated);
    renderGrid();
    showToast("Photo rotated & saved!");
  } catch (err) {
    showToast(err.message);
  } finally {
    leftBtn.disabled = false;
    rightBtn.disabled = false;
  }
}

document.getElementById("addRotateLeftBtn").addEventListener("click", () => rotateAddPreview(-90));
document.getElementById("addRotateRightBtn").addEventListener("click", () => rotateAddPreview(90));
document.getElementById("detailRotateLeftBtn").addEventListener("click", () => rotateDetailItem(-90));
document.getElementById("detailRotateRightBtn").addEventListener("click", () => rotateDetailItem(90));

loadItems();
