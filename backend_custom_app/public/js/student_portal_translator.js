/*
 * Student Portal language translator bootstrap (backend_custom_app).
 *
 * The Student Portal (/student-portal) is a plain website page: it has no
 * Desk bundle, so jQuery, frappe.call, frappe.ui.Dialog and custom_login's
 * translator (desk_auto_translate.js) are all missing, and the shared
 * `backendDashboardLanguageTranslator` API from desk_dashboard_topbar.js
 * cannot exist on its own. The portal header language select therefore
 * stayed hidden.
 *
 * This script fills exactly those gaps so the portal behaves like the Desk
 * topbar used by the Admin and Instructor dashboards:
 *   1. load jQuery (Frappe's own copy),
 *   2. install a minimal frappe shim (call / confirm / show_alert / Dialog),
 *   3. load custom_login's desk_auto_translate.js unchanged - its consent,
 *      GTranslate widget loading and dialog flow are reused as-is,
 *   4. load desk_dashboard_topbar.js so `backendDashboardLanguageTranslator`
 *      is available in this window.
 *
 * It no-ops when the API already exists here or is provided by the parent
 * Desk frame, and it never modifies custom_login.
 */
(function () {
	'use strict';

	var READY_EVENT = 'backend-dashboard-translator-ready';
	var TOPBAR_SCRIPT = '/assets/backend_custom_app/js/desk_dashboard_topbar.js?v=9';
	var JQUERY_SCRIPT = '/assets/frappe/js/lib/jquery/jquery.min.js';
	var TRANSLATOR_SCRIPT = '/assets/custom_login/js/desk_auto_translate.js';
	var TRANSLATOR_CSS = '/assets/custom_login/css/desk_auto_translate.css';

	if (window.__studentPortalTranslatorBootstrapped) {
		return;
	}
	window.__studentPortalTranslatorBootstrapped = true;

	// Resolved once custom_login's own get_settings call has come back, so the
	// header select is only advertised when the translator can actually apply
	// a language.
	var resolveTranslatorSettings = function () {};
	var translatorSettingsPromise = new Promise(function (resolve) {
		resolveTranslatorSettings = resolve;
	});

	function delay(ms) {
		return new Promise(function (resolve) {
			window.setTimeout(resolve, ms);
		});
	}

	function signalReady() {
		window.__studentPortalTranslatorReady = true;
		try {
			window.dispatchEvent(new Event(READY_EVENT));
		} catch (error) {}
		try {
			if (window.top && window.top !== window) {
				window.top.dispatchEvent(new Event(READY_EVENT));
			}
		} catch (error) {}
	}

	function loadScript(src) {
		return new Promise(function (resolve, reject) {
			var script = document.createElement('script');
			script.src = src;
			script.async = true;
			script.onload = function () {
				resolve();
			};
			script.onerror = function () {
				reject(new Error('Failed to load ' + src));
			};
			document.head.appendChild(script);
		});
	}

	function loadStyle(href) {
		if (document.querySelector('link[data-student-portal-translator="1"]')) {
			return;
		}
		var link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = href;
		link.setAttribute('data-student-portal-translator', '1');
		document.head.appendChild(link);
	}

	function ensureJQuery() {
		if (window.jQuery) {
			return Promise.resolve();
		}
		return loadScript(JQUERY_SCRIPT);
	}

	// Minimal modal matching the pieces custom_login's desk_auto_translate.js
	// and desk_dashboard_topbar.js rely on: fields_dict.*.$wrapper (jQuery),
	// show()/hide(), a `.modal` ancestor and `.standard-actions .btn-primary`.
	function PortalDialog(options) {
		options = options || {};

		var root = document.createElement('div');
		root.className = 'modal student-portal-translator-modal';
		root.setAttribute('role', 'dialog');
		root.setAttribute('aria-modal', 'true');
		root.innerHTML =
			'<div class="modal-dialog">' +
			'<div class="modal-content">' +
			'<div class="modal-header"><span class="modal-title"></span></div>' +
			'<div class="modal-body"></div>' +
			'<div class="modal-footer"><div class="standard-actions">' +
			'<button type="button" class="btn btn-default student-portal-translator-cancel">Cancel</button>' +
			'<button type="button" class="btn btn-primary"></button>' +
			'</div></div>' +
			'</div>' +
			'</div>';

		root.querySelector('.modal-title').textContent = options.title || '';
		var primaryButton = root.querySelector('.standard-actions .btn-primary');
		primaryButton.textContent = options.primary_action_label || 'Apply';
		primaryButton.addEventListener('click', function () {
			if (typeof options.primary_action === 'function') {
				options.primary_action();
			}
		});
		root.querySelector('.student-portal-translator-cancel').addEventListener('click', function () {
			this.hide();
		}.bind(this));

		this.fields_dict = {};
		(options.fields || []).forEach(function (field) {
			if (!field || !field.fieldname) {
				return;
			}
			var holder = document.createElement('div');
			holder.setAttribute('data-fieldname', field.fieldname);
			root.querySelector('.modal-body').appendChild(holder);
			this.fields_dict[field.fieldname] = {
				$wrapper: window.jQuery(holder)
			};
		}, this);

		this.show = function () {
			if (!root.parentNode) {
				document.body.appendChild(root);
			}
			root.classList.add('show');
		};

		this.hide = function () {
			root.classList.remove('show');
		};

		// custom_login updates the consent note while the dialog is still
		// detached on Desk; keep the element in the document from the start.
		document.body.appendChild(root);
	}

	function ensureFrappeShim() {
		window.frappe = window.frappe || {};
		var frappe = window.frappe;

		if (typeof window.__ !== 'function') {
			window.__ = function (text) {
				return text;
			};
		}

		if (typeof frappe.call !== 'function') {
			frappe.call = function (opts) {
				opts = opts || {};
				var url = '/api/method/' + String(opts.method || '').replace(/^\/api\/method\//, '');
				if (opts.args) {
					url += '?' + new URLSearchParams(opts.args).toString();
				}

				fetch(url, {
					method: 'GET',
					credentials: 'include',
					headers: { Accept: 'application/json' }
				})
					.then(function (response) {
						return response.json();
					})
					.then(function (data) {
						if (String(opts.method).indexOf('custom_login.api.translator.get_settings') !== -1) {
							resolveTranslatorSettings();
						}
						if (typeof opts.callback === 'function') {
							opts.callback(data);
						}
					})
					.catch(function (error) {
						if (String(opts.method).indexOf('custom_login.api.translator.get_settings') !== -1) {
							resolveTranslatorSettings();
						}
						if (typeof opts.error === 'function') {
							opts.error(error);
						} else if (typeof opts.callback === 'function') {
							opts.callback({});
						}
					});

				return { message: null };
			};
		}

		if (typeof frappe.confirm !== 'function') {
			frappe.confirm = function (message, onConfirm, onCancel) {
				if (window.confirm(message)) {
					if (typeof onConfirm === 'function') {
						onConfirm();
					}
				} else if (typeof onCancel === 'function') {
					onCancel();
				}
			};
		}

		if (!frappe.show_alert) {
			frappe.show_alert = function () {};
		}

		frappe.pages = frappe.pages || {};
		frappe.ui = frappe.ui || {};
		if (typeof frappe.ui.Dialog !== 'function') {
			frappe.ui.Dialog = PortalDialog;
		}
	}

	function boot() {
		// The shared API is already available here or in the parent Desk frame:
		// nothing to bootstrap, just tell listeners it is ready.
		var localApi = !!window.backendDashboardLanguageTranslator;
		var topApi = false;
		try {
			topApi = window.top && window.top !== window && !!window.top.backendDashboardLanguageTranslator;
		} catch (error) {
			topApi = false;
		}
		if (localApi || topApi) {
			signalReady();
			return;
		}

		ensureJQuery()
			.then(ensureFrappeShim)
			.then(function () {
				loadStyle(TRANSLATOR_CSS);
			})
			.then(function () {
				if (window.__CUSTOM_LOGIN_TRANSLATOR_LOADED__) {
					resolveTranslatorSettings();
					return null;
				}
				return loadScript(TRANSLATOR_SCRIPT);
			})
			.then(function () {
				// custom_login registers its init on the Desk `app_ready` event.
				try {
					window.jQuery(document).trigger('app_ready');
				} catch (error) {}
				return Promise.race([translatorSettingsPromise, delay(4000)]);
			})
			.then(function () {
				if (window.backendDashboardLanguageTranslator) {
					return null;
				}
				return loadScript(TOPBAR_SCRIPT);
			})
			.then(signalReady)
			.catch(function (error) {
				if (window.console && console.warn) {
					console.warn('[student-portal-translator]', error);
				}
				signalReady();
			});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot);
	} else {
		boot();
	}
})();
