import { Plugin } from 'obsidian';
import { DEFAULT_SETTINGS, VimiumSettings, VimiumSettingTab } from './settings';
import tlds from './tlds';
import { MarkerData } from './types';
import { createMarker, findMarkerMatch, updateMarkerText } from './utils';

export default class Vimium extends Plugin {
	settings: VimiumSettings;
	showMarkers = false;
	markers: MarkerData[] = [];
	containerEl: HTMLElement;
	activeDoc: Document;
	registeredWindows = new WeakSet<Window>();
	input = "";

	async onload() {
		await this.loadSettings();

		this.addCommand({
			id: 'show-markers',
			name: 'Show markers',
			callback: () => {
				if (this.showMarkers) {
					this.destroyMarkers();
					this.input = "";
				}
				this.showMarkers = true;
				this.createMarkers();
			}
		});

		// Handle input in the main window; popout windows are registered lazily when
		// markers are first shown in them (see createMarkers / ensureWindowRegistered).
		this.ensureWindowRegistered(window);

		this.registerEvent(this.app.workspace.on("resize", () => {
			if (this.showMarkers) {
				this.updateMarkers();
			}
		}));

		this.addSettingTab(new VimiumSettingTab(this.app, this));
	}

	// Attach input handlers to a window once, so markers respond in whichever window
	// currently has focus (primary or popout).
	ensureWindowRegistered(win: Window | null) {
		if (!win || this.registeredWindows.has(win)) {
			return;
		}
		this.registeredWindows.add(win);
		this.registerDomEvent(win, "keydown", (event: KeyboardEvent) => this.handleKeydown(event, win));
		this.registerDomEvent(win, "mousedown", this.handleMousedown);
	}

	handleKeydown = (event: KeyboardEvent, win: Window) => {
		if (!this.showMarkers) {
			return;
		}

		// Obsidian forwards keyboard events from popout windows to the main window,
		// so one keypress can reach several windows' listeners. Only the listener of
		// the window that owns the current marker session may handle it.
		if (win !== this.activeDoc?.defaultView) {
			return;
		}

		// Ignore modifier combinations (e.g. the Alt+F hotkey that opens the markers)
		// so the trigger keystroke isn't captured as marker input.
		if (event.altKey || event.ctrlKey || event.metaKey) {
			return;
		}

		if (this.input !== "" && event.key === "Backspace") {
			this.input = this.input.slice(0, -1);
			this.updateMarkers();
		} else if (event.key === "Backspace" || event.key === "Escape") {
			this.showMarkers = false;
			this.input = "";
			this.destroyMarkers();
		} else if (event.key.length === 1 && event.key.match(/[a-zA-Z]/)) {
			this.input += event.key.toLowerCase();

			const result = findMarkerMatch(this.input, this.markers);
			if (result) {
				// Interact with element
				const clickableEl = result.parentEl;
				if (clickableEl.getAttribute('contenteditable') === 'true') {
					clickableEl.focus();
				} else {
					clickableEl.click();
				}

				// Reset
				this.showMarkers = false;
				this.destroyMarkers();
				this.input = "";
			} else {
				this.updateMarkers();
			}
		}

		event.preventDefault();
	};

	handleMousedown = () => {
		if (!this.showMarkers) {
			return;
		}

		this.showMarkers = false;
		this.input = "";
		this.destroyMarkers();
	};

	createMarkers() {
		// Operate on the currently focused window (primary or popout)
		const doc = activeDocument;
		this.activeDoc = doc;
		this.ensureWindowRegistered(doc.defaultView);

		// Select clickable elements
		const clickableElements = doc.querySelectorAll(this.settings.clickableCssSelector);

		// Create container
		this.containerEl = doc.body.createDiv();
		this.containerEl.addClass("vimium-container");
		const containerInnerEl = this.containerEl.createDiv();
		containerInnerEl.addClass("vimium-container-inner");
		this.containerEl.setCssProps({
			"--marker-size": `${this.settings.markerSize}px`,
		});

		// Create markers
		for (let i = 0; i < Math.min(clickableElements.length, tlds.length); i++) {
			const clickableEl = clickableElements[i] as HTMLElement;
			const text = tlds[i];
			const marker = createMarker(text, clickableEl, this.input);
			if (marker) {
				this.markers.push(marker);
				containerInnerEl.appendChild(marker.el);
			}
		}
	}

	updateMarkers() {
		for (const marker of this.markers) {
			const rect = marker.parentEl.getBoundingClientRect();
			marker.el.setCssProps({
				"--top": `${rect.top}px`,
				"--left": `${rect.left}px`,
				display: marker.text.startsWith(this.input) ? "block" : "none"
			});
			updateMarkerText(marker, this.input);
		}
	}

	destroyMarkers() {
		// Remove parent container
		this.containerEl.parentNode?.removeChild(this.containerEl);

		// Delete markers
		this.markers = [];
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

