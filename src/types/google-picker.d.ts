/**
 * Minimal ambient declarations for the Google Picker API (loaded at runtime from
 * https://apis.google.com/js/api.js via gapi.load("picker", ...)).
 *
 * Only the surface actually used by GoogleDrivePicker.tsx is declared here — this
 * is intentionally not exhaustive. Do not add @ts-ignore at call sites; extend
 * this file instead.
 */

declare namespace google {
	namespace picker {
		enum ViewId {
			DOCS = "docs",
			DOCS_IMAGES = "docs-images",
			DOCS_VIDEOS = "docs-videos",
		}
		enum DocsViewMode {
			GRID = "grid",
			LIST = "list",
		}

		enum Action {
			CANCEL = "cancel",
			PICKED = "picked",
			LOADED = "loaded",
		}

		enum Response {
			ACTION = "action",
			DOCUMENTS = "docs",
			VIEW = "viewToken",
		}

		enum Document {
			ID = "id",
			NAME = "name",
			MIME_TYPE = "mimeType",
			URL = "url",
		}

		/** A picked document. Indexable to allow both dot- and Document-enum access. */
		interface DocumentObject {
			id: string
			name?: string
			mimeType?: string
			url?: string
			sizeBytes?: number
			[key: string]: unknown
		}

		interface ResponseObject {
			action: Action
			docs: DocumentObject[]
			[key: string]: unknown
		}

		class DocsView {
			constructor(viewId?: ViewId)
			setMimeTypes(mimeTypes: string): DocsView
			setSelectFolderEnabled(enabled: boolean): DocsView
			setIncludeFolders(include: boolean): DocsView
			setOwnedByMe(ownedByMe: boolean): DocsView
			setMode(mode: DocsViewMode): DocsView
		}

		class Picker {
			setVisible(visible: boolean): Picker
			dispose(): void
			isVisible(): boolean
		}

		class PickerBuilder {
			addView(view: DocsView | ViewId): PickerBuilder
			setOAuthToken(token: string): PickerBuilder
			setDeveloperKey(key: string): PickerBuilder
			setAppId(appId: string): PickerBuilder
			setOrigin(origin: string): PickerBuilder
			setTitle(title: string): PickerBuilder
			setCallback(callback: (data: ResponseObject) => void): PickerBuilder
			enableFeature(feature: unknown): PickerBuilder
			disableFeature(feature: unknown): PickerBuilder
			build(): Picker
		}
	}
}

interface GApi {
	load(apiName: string, callback: (() => void) | { callback: () => void; onerror?: () => void }): void
}

interface Window {
	gapi?: GApi
	google?: {
		picker?: typeof google.picker
	}
}

declare const gapi: GApi
