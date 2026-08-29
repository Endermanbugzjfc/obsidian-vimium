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

		// Register input handlers on the main window and on every popout window so
		// that markers respond in whichever window currently has focus.
		this.registerWindowEvents(window);
		this.registerEvent(this.app.workspace.on("window-open", (_workspaceWindow, win) => {
			this.registerWindowEvents(win);
		}));

		this.registerEvent(this.app.workspace.on("resize", () => {
			if (this.showMarkers) {
				this.updateMarkers();
			}
		}));

		this.addSettingTab(new VimiumSettingTab(this.app, this));
	}

	registerWindowEvents(win: Window) {
		this.registerDomEvent(win, "keydown", this.handleKeydown);
		this.registerDomEvent(win, "mousedown", this.handleMousedown);
	}

	handleKeydown = (event: KeyboardEvent) => {
		if (!this.showMarkers) {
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

