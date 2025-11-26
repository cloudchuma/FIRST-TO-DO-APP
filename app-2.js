// ===== Storage and state =====
// Load events and completed from localStorage (or use empty arrays if none)
let events = JSON.parse(localStorage.getItem("events_v2")) || [];
let completed = JSON.parse(localStorage.getItem("completed_v2")) || [];

// Save to localStorage
function saveAll() {
    localStorage.setItem("events_v2", JSON.stringify(events));
    localStorage.setItem("completed_v2", JSON.stringify(completed));
}

// ===== Helpers =====

// Create a readable countdown from milliseconds difference
function formatCountdown(ms) {
    // If already past
    if (ms <= 0) return "0s left";
    const s = Math.floor(ms / 1000);
    const days = Math.floor(s / 86400);
    const hours = Math.floor((s % 86400) / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = s % 60;
    return `${days}d ${hours}h ${minutes}m ${seconds}s left`;
}

// Show a popup notification on the page
function showPopup(message) {
    const container = document.getElementById("popupContainer");
    const div = document.createElement("div");
    div.className = "popup";
    div.textContent = message;
    container.appendChild(div);
    // Remove after animation finishes (5s)
    setTimeout(() => div.remove(), 5000);
}

// Play the completion sound
function playAlertSound() {
    const sound = document.getElementById("alertSound");
    if (sound) sound.play().catch(() => { /* ignore autoplay issues */ });
}

// Compute per-event progress percentage (from createdAt → deadline)
function computeProgress(evt) {
    const now = Date.now();
    const total = Math.max(evt.deadline - evt.createdAt, 1); // prevent divide by zero
    const elapsed = Math.min(Math.max(now - evt.createdAt, 0), total);
    return Math.floor((elapsed / total) * 100);
}

// Update overall progress bar text and width
function updateOverallProgress() {
    const total = events.length + completed.length;
    const percent = total === 0 ? 0 : Math.floor((completed.length / total) * 100);
    const bar = document.getElementById("overallBar");
    const stats = document.getElementById("statsText");
    bar.style.width = percent + "%";
    bar.textContent = percent + "%";
    stats.textContent = `${completed.length} completed out of ${total} total`;
}

// Convert relative amount+unit to milliseconds
function relativeMs(amount, unit) {
    const n = Number(amount);
    if (!n || n <= 0) return 0;
    switch (unit) {
        case "seconds": return n * 1000;
        case "minutes": return n * 60 * 1000;
        case "hours": return n * 60 * 60 * 1000;
        case "days": return n * 24 * 60 * 60 * 1000;
        case "months": return n * 30 * 24 * 60 * 60 * 1000; // approx 30 days
        case "years": return n * 365 * 24 * 60 * 60 * 1000; // 365 days
        default: return 0;
    }
}

// ===== DOM bindings =====
const titleInput = document.getElementById("titleInput");
const modeExact = document.getElementById("modeExact");
const modeRelative = document.getElementById("modeRelative");
const exactWrap = document.getElementById("exactWrap");
const relativeWrap = document.getElementById("relativeWrap");

const dateInput = document.getElementById("dateInput");
const timeInput = document.getElementById("timeInput");

const amountInput = document.getElementById("amountInput");
const unitSelect = document.getElementById("unitSelect");

const addBtn = document.getElementById("addBtn");
const clearCompletedBtn = document.getElementById("clearCompletedBtn");

const upcomingList = document.getElementById("upcomingList");
const ongoingList = document.getElementById("ongoingList");
const completedList = document.getElementById("completedList");

// Toggle scheduling mode UI (exact vs relative)
function refreshModeUI() {
    if (modeExact.checked) {
        exactWrap.classList.remove("hidden");
        relativeWrap.classList.add("hidden");
    } else {
        relativeWrap.classList.remove("hidden");
        exactWrap.classList.add("hidden");
    }
}

// Initialize mode toggles
modeExact.addEventListener("change", refreshModeUI);
modeRelative.addEventListener("change", refreshModeUI);

// ===== Event CRUD =====

// Add event handler
// ===== Add event handler (fixed) =====
addBtn.addEventListener("click", () => {
    const title = (titleInput.value || "").trim();
    if (!title) {
        showPopup("Please enter a title.");
        return;
    }

    // Determine deadline from the selected mode
    let deadlineMs = 0;

    if (modeExact.checked) {
        const dateVal = dateInput.value;   // e.g., "2026-02-14"
        const timeVal = timeInput.value;   // e.g., "13:30"
        if (!dateVal) {
            showPopup("Please choose a date.");
            return;
        }
        const iso = timeVal ? `${dateVal}T${timeVal}:00` : `${dateVal}T00:00:00`;
        const d = new Date(iso);
        if (isNaN(d.getTime())) {
            showPopup("Invalid date/time selected.");
            return;
        }
        deadlineMs = d.getTime();
    } else {
        // Relative mode: amount + unit
        const amount = amountInput.value;
        const unit = unitSelect.value;
        const rel = relativeMs(amount, unit);
        if (rel <= 0) {
            showPopup("Please enter a valid amount and unit.");
            return;
        }
        deadlineMs = Date.now() + rel;
    }

    // Create event object (store createdAt for progress calculations)
    const evt = {
        id: (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
        title,
        createdAt: Date.now(),
        deadline: deadlineMs
    };

    // Add to events and persist
    events.push(evt);
    saveAll();

    // Refresh UI and notify
    renderAll();
    showPopup(`Added: "${evt.title}"`);
});


// Delete upcoming/ongoing event
function deleteEvent(id) {
    events = events.filter(e => e.id !== id);
    saveAll();
    renderAll();
}
// Mark event as completed manually
function completeEvent(id) {
    const idx = events.findIndex(e => e.id === id);
    if (idx >= 0) {
        const evt = events[idx];
        // Move to completed
        completed.push(evt);
        // Remove from upcoming/ongoing
        events.splice(idx, 1);
        saveAll();
        // Notify and sound
        showPopup(`🎉 You are doing well. Completed: ${evt.title}`);
        playAlertSound();
        renderAll();
    }
}

// Clear all completed items
clearCompletedBtn.addEventListener("click", () => {
    completed = [];
    saveAll();
    renderAll();
});

// ===== Rendering =====

// Render upcoming (right panel), ongoing (left panel), completed (left panel), and overall bar
function renderAll() {
    // Sort upcoming by deadline ascending
    events.sort((a, b) => a.deadline - b.deadline);
    // Clear lists
    upcomingList.innerHTML = "";
    ongoingList.innerHTML = "";
    completedList.innerHTML = "";

    const now = Date.now();

    // Upcoming + Ongoing
    for (const evt of events) {
        const timeLeftMs = evt.deadline - now;

        // Build a shared content block for title + metadata
        const readableDeadline = new Date(evt.deadline).toLocaleString();

        // Create upcoming list item (ordered list on the right)
        const upcomingLi = document.createElement("li");
        upcomingLi.className = "item";

        const upcomingTitle = document.createElement("div");
        upcomingTitle.innerHTML = `
      <div class="item-title twinkle">${evt.title}</div>
      <div class="item-meta">Ends: ${readableDeadline} — ${formatCountdown(timeLeftMs)}</div>
      `;
        const upcomingControls = document.createElement("div"); upcomingControls.className = "item-controls";
        const btnDoneU = document.createElement("button"); btnDoneU.className = "btn btn-outline"; btnDoneU.textContent = "Mark done"; btnDoneU.onclick = () => completeEvent(evt.id);
        const btnDelU = document.createElement("button"); btnDelU.className = "btn btn-outline"; btnDelU.textContent = "Delete"; btnDelU.onclick = () => deleteEvent(evt.id);
        upcomingControls.appendChild(btnDoneU); upcomingControls.appendChild(btnDelU);

        upcomingLi.appendChild(upcomingTitle);
        upcomingLi.appendChild(upcomingControls);
        upcomingList.appendChild(upcomingLi);

        // Ongoing section (left): show live per-event progress bar
        const ongoingLi = document.createElement("li");
        ongoingLi.className = "item";

        const progressPct = computeProgress(evt);

        const ongoingTitle = document.createElement("div");
        ongoingTitle.innerHTML = `
      <div class="item-title">${evt.title}</div>
      <div class="item-meta">Progress: ${progressPct}% — ${formatCountdown(timeLeftMs)}</div>
       <div class="progress" style="margin-top:8px;">
        <div class="progress-bar" style="width:${progressPct}%;">${progressPct}%</div>
      </div>
    `;

        const ongoingControls = document.createElement("div");
        ongoingControls.className = "item-controls";

        const btnDoneO = document.createElement("button");
        btnDoneO.className = "btn btn-outline";
        btnDoneO.textContent = "Mark done";
        btnDoneO.onclick = () => completeEvent(evt.id);

        const btnDelO = document.createElement("button");
        btnDelO.className = "btn btn-outline";
        btnDelO.textContent = "Delete";
        btnDelO.onclick = () => deleteEvent(evt.id);

        ongoingControls.appendChild(btnDoneO);
        ongoingControls.appendChild(btnDelO);

        ongoingLi.appendChild(ongoingTitle);
        ongoingLi.appendChild(ongoingControls);
        ongoingList.appendChild(ongoingLi);

        // Auto-complete when time runs out
        if (timeLeftMs <= 0) {
            completeEvent(evt.id);
        }
    }

    // Completed list (left)
    for (const evt of completed) {
        const li = document.createElement("li");
        li.className = "item done";
        li.innerHTML = `
      <div>
        <div class="item-title">${evt.title}</div>
        <div class="item-meta">Completed at: ${new Date(evt.deadline).toLocaleString()}</div>
      </div>
      <div class="item-controls">
        <button class="btn btn-outline" onclick="removeCompleted('${evt.id || ''}')">Delete</button>
      </div>
    `;
        completedList.appendChild(li);
    }
    // Update overall bar
    updateOverallProgress();
}

// Delete an item from completed list
function removeCompleted(id) {
    if (!id) {
        // If id missing (older entries), remove first element
        completed.shift();
    } else {
        completed = completed.filter(c => c.id !== id);
    }
    saveAll();
    renderAll();
}

// ===== Live ticker =====
// Re-render every second for live countdowns and progress bars
setInterval(renderAll, 1000);

// Initial render on page load
renderAll();

// ===== Mode UI boot =====
refreshModeUI();
// ===== Extra: auto-complete notifier when deadline passes =====
// We already auto-complete inside renderAll(), which triggers popup+sound via completeEvent().
