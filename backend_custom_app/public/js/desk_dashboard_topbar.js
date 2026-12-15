if (!window.backendDashboardThemeSync) {
	window.backendDashboardThemeSync = (function () {
		var state = {
			observer: null,
			media: null,
			frame: null,
			bar: null,
			button: null,
			mediaBound: false,
			visibilityBound: false
		};

		function resolveTheme() {
			var root = document.documentElement;
			var mode = String(root.getAttribute('data-theme-mode') || '').toLowerCase();
			var explicit = String(root.getAttribute('data-theme') || '').toLowerCase();
			var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
			if (mode === 'automatic' || mode === 'auto') {
				return prefersDark ? 'dark' : 'light';
			}
			if (mode === 'dark' || mode === 'light') {
				return mode;
			}
			if (explicit === 'dark' || explicit === 'light') {
				return explicit;
			}
			return prefersDark ? 'dark' : 'light';
		}

		function fadeRoot(root) {
			if (!root) {
				return;
			}
			root.classList.add('qb-theme-syncing');
			window.setTimeout(function () {
				root.classList.remove('qb-theme-syncing');
			}, 220);
		}

		function apply() {
			var themeName = resolveTheme();
			var root = document.documentElement;
			root.classList.add('qb-theme-syncing');
			if (state.bar) {
				state.bar.classList.toggle('is-dark', themeName === 'dark');
			}
			if (state.button) {
				state.button.setAttribute('aria-pressed', themeName === 'dark' ? 'true' : 'false');
			}
			var frame = state.frame;
			if (frame) {
				var frameRoot = frame.contentDocument && frame.contentDocument.documentElement;
				if (frameRoot) {
					frameRoot.setAttribute('data-theme', themeName);
					frameRoot.setAttribute('data-theme-mode', themeName);
					frameRoot.style.colorScheme = themeName;
					fadeRoot(frameRoot);
				}
				if (frame.contentWindow) {
					frame.contentWindow.postMessage({
						type: 'backend-dashboard-theme',
						theme: themeName
					}, window.location.origin);
				}
			}
			fadeRoot(root);
		}

		function observe() {
			if (!state.observer) {
				state.observer = new MutationObserver(apply);
			}
			state.observer.observe(document.documentElement, {
				attributes: true,
				attributeFilter: ['data-theme', 'data-theme-mode']
			});
			if (!state.mediaBound && window.matchMedia) {
				state.media = window.matchMedia('(prefers-color-scheme: dark)');
				state.media.addEventListener('change', apply);
				state.mediaBound = true;
			}
		}

		function disconnect() {
			if (state.observer) {
				state.observer.disconnect();
			}
		}

		if (!state.visibilityBound) {
			document.addEventListener('visibilitychange', function () {
				if (document.visibilityState === 'hidden') {
					disconnect();
				} else {
					observe();
					apply();
				}
			});
			window.addEventListener('pagehide', disconnect);
			window.addEventListener('pageshow', function () {
				observe();
				apply();
			});
			state.visibilityBound = true;
		}

		observe();

		return {
			attach: function (frame, bar, button) {
				state.frame = frame;
				state.bar = bar;
				state.button = button;
				observe();
				apply();
			},
			apply: apply,
			resolve: resolveTheme
		};
	})();
}

window.backendDashboardLanguageTranslator = (function () {
	var STORAGE_KEY = 'desk_auto_translate_language';
	var cachedSettings = null;
	var settingsPromise = null;

	var LANGUAGE_LABELS = {
		en: 'English',
		kn: 'Kannada (ಕನ್ನಡ)',
		hi: 'Hindi (हिन्दी)',
		ta: 'Tamil (தமிழ்)',
		te: 'Telugu (తెలుగు)'
	};

	function $(selector) {
		return Array.prototype.slice.call(document.querySelectorAll(selector));
	}

	function getStored(key) {
		try { return localStorage.getItem(key); } catch (error) { return null; }
	}

	function languageLabel(language) {
		return LANGUAGE_LABELS[language] || language;
	}

	function getSettings() {
		if (cachedSettings) return Promise.resolve(cachedSettings);
		if (settingsPromise) return settingsPromise;
		if (!window.frappe || typeof frappe.call !== 'function') {
			return Promise.resolve({ enabled: false, languages: [], default_language: 'en' });
		}

		settingsPromise = new Promise(function (resolve) {
			frappe.call({
				method: 'custom_login.api.translator.get_settings',
				callback: function (response) {
					cachedSettings = (response && response.message) || { enabled: false };
					settingsPromise = null;
					resolve(cachedSettings);
				},
				error: function () {
					cachedSettings = { enabled: false, languages: [], default_language: 'en' };
					settingsPromise = null;
					resolve(cachedSettings);
				}
			});
		});

		return settingsPromise;
	}

	function currentLanguage(settings) {
		var source = (settings && settings.default_language) || 'en';
		var languages = (settings && settings.languages) || [];
		var language = getStored(STORAGE_KEY) || source;
		return languages.indexOf(language) === -1 ? source : language;
	}

	function sync(language) {
		$('.backend-dashboard-language-select, .student-language-translator').forEach(function (select) {
			select.value = language;
		});
		window.dispatchEvent(new CustomEvent('backend-dashboard-language-change', { detail: { language: language } }));
	}

	function confirmPendingFrappeConsent() {
		// custom_login shows a Frappe confirm modal (not window.confirm) when
		// approval is required. Our auto-click on Apply triggers it; confirm it
		// so the translation actually applies instead of hanging.
		[150, 350, 700, 1200].forEach(function (wait) {
			window.setTimeout(function () {
				var modals = Array.prototype.slice.call(document.querySelectorAll('.modal.show'));
				modals.forEach(function (modal) {
					if (modal.querySelector('.dat-translator-dialog')) return;
					var body = modal.querySelector('.modal-body, .msgprint, .frappe-confirm-message');
					var text = body ? (body.textContent || '') : '';
					if (text.indexOf('GTranslate') === -1) return;
					var yes = modal.querySelector('.btn-primary, .btn-modal-primary');
					if (yes) yes.click();
				});
			}, wait);
		});
	}

	function triggerCustomLoginTranslator(language) {
		var captured = null;
		var desktop = { add_menu_item: function (item) { captured = item; } };
		var jQuery = window.jQuery || window.$;
		if (!jQuery || typeof jQuery(document).trigger !== 'function') return;

		// custom_login registers this item on Frappe's desktop_screen event.
		jQuery(document).trigger('desktop_screen', [{ desktop: desktop }]);
		if (!captured || typeof captured.onClick !== 'function') return;
		if (captured.condition && !captured.condition()) return;

		captured.onClick();

		window.setTimeout(function () {
			var select = document.querySelector('.dat-translator-dialog .dat-language-select') ||
				document.querySelector('.dat-language-select');
			if (!select) return;

			if (!select.querySelector('option[value="' + language + '"]')) return;
			select.value = language;

			var modal = select.closest('.modal') || document;
			var apply = modal.querySelector('.standard-actions .btn-primary, .btn-primary') ||
				document.querySelector('.modal.show .standard-actions .btn-primary');
			if (apply) {
				apply.click();
				confirmPendingFrappeConsent();
			}
		}, 250);
	}

	function apply(language) {
		return getSettings().then(function (settings) {
			if (!settings || !settings.enabled) return;
			var languages = Array.isArray(settings.languages) ? settings.languages : [];
			if (languages.indexOf(language) === -1) return;

			triggerCustomLoginTranslator(language);
			sync(language);
		});
	}

	function renderSelect(select) {
		select.classList.add('notranslate');
		select.setAttribute('aria-label', 'Select Language');
		select.setAttribute('title', 'Select Language');

		getSettings().then(function (settings) {
			var enabled = !!(settings && settings.enabled);
			var languages = enabled && Array.isArray(settings.languages) ? settings.languages : [];
			var value = currentLanguage(settings || {});
			var label = (settings && settings.select_language_label) || 'Select Language';

			select.setAttribute('aria-label', label);
			select.setAttribute('title', label);
			select.innerHTML = '';
			select.disabled = !enabled;
			select.hidden = !enabled;
			if (select.parentNode && select.parentNode.classList && select.parentNode.classList.contains('backend-dashboard-language-mobile')) {
				select.parentNode.hidden = !enabled;
			}

			languages.forEach(function (language) {
				var option = document.createElement('option');
				option.value = language;
				option.textContent = languageLabel(language);
				select.appendChild(option);
			});

			if (!languages.length && value) {
				var currentOption = document.createElement('option');
				currentOption.value = value;
				currentOption.textContent = languageLabel(value);
				select.appendChild(currentOption);
			}

			select.value = value;
		});
	}

	function attach(select) {
		select.className = (select.className ? select.className + ' ' : '') + 'backend-dashboard-language-select';
		select.addEventListener('change', function () { apply(select.value); });
		renderSelect(select);
		return select;
	}

	return {
		getSettings: getSettings,
		apply: apply,
		currentLanguage: currentLanguage,
		languageLabel: languageLabel,
		renderSelect: renderSelect,
		attach: attach,
		sync: sync
	};
})();

window.backendDashboardTopbarCreate = function (page, role) {
	var wrapper = page.wrapper && page.wrapper[0];
	var pageHead = page.page_head && page.page_head[0];
	var main = page.main && page.main[0];

	if (!wrapper || !pageHead || !main || wrapper.querySelector('.backend-dashboard-topbar')) {
		return;
	}

	var style = document.getElementById('backend-dashboard-topbar-style');
	if (!style) {
		style = document.createElement('link');
		style.id = 'backend-dashboard-topbar-style';
		style.rel = 'stylesheet';
		style.href = '/assets/backend_custom_app/css/desk_dashboard_topbar.css?v=9';
		document.head.appendChild(style);
	}

	pageHead.classList.add('backend-dashboard-page-head');
	pageHead.style.display = 'none';
	main.classList.add('backend-dashboard-main');
	wrapper.classList.add('backend-dashboard-wrapper');

	var bar = document.createElement('div');
	bar.className = 'backend-dashboard-topbar';

	var leading = document.createElement('div');
	leading.className = 'backend-dashboard-leading';

	var breadcrumb = pageHead.querySelector('.navbar-breadcrumbs');
	var homeLink = breadcrumb && breadcrumb.querySelector('a');
	if (homeLink) {
		homeLink.classList.add('backend-dashboard-home');
		homeLink.setAttribute('aria-label', 'Home');
		leading.appendChild(homeLink);
	}

	var hamburger = pageHead.querySelector('.sidebar-toggle-btn');
	if (hamburger) {
		hamburger.classList.add('backend-dashboard-hamburger');
		hamburger.setAttribute('aria-label', 'Toggle navigation');
		leading.appendChild(hamburger);
	}

	var search = document.createElement('button');
	search.type = 'button';
	search.className = 'backend-dashboard-search';
	search.setAttribute('aria-label', 'Search or type a command (Ctrl+K)');
	search.innerHTML = '<span class="backend-dashboard-search-icon">' + frappe.utils.icon('search', 'sm') + '</span><span class="backend-dashboard-search-label">Search or type a command (Ctrl+K)</span>';

	var actions = document.createElement('div');
	actions.className = 'backend-dashboard-actions';

	var theme = document.createElement('button');
	theme.type = 'button';
	theme.className = 'backend-dashboard-theme';
	theme.setAttribute('aria-label', 'Toggle theme');
	theme.innerHTML = '<span class="backend-dashboard-theme-icon">' + frappe.utils.icon('sun', 'xs') + '</span><span class="backend-dashboard-theme-knob"></span><span class="backend-dashboard-theme-icon">' + frappe.utils.icon('moon', 'xs') + '</span>';

	var avatarButton = document.createElement('button');
	avatarButton.type = 'button';
	avatarButton.className = 'backend-dashboard-avatar';
	avatarButton.setAttribute('aria-label', 'Open account menu');
	avatarButton.setAttribute('aria-haspopup', 'menu');
	avatarButton.setAttribute('aria-expanded', 'false');
	avatarButton.setAttribute('aria-controls', 'backend-dashboard-account-menu');

	var currentUserInfo = frappe.user_info ? frappe.user_info(frappe.session.user) : {};
	var fullName = currentUserInfo.fullname || frappe.session.user;
	var avatar = currentUserInfo.image;
	if (avatar) {
		avatarButton.innerHTML = '<img src="' + frappe.utils.escape_html(avatar) + '" alt="">';
	} else {
		var initials = fullName.split(/\s+/);
		var initialsText = initials.length > 1 ? initials[0].charAt(0) + initials[initials.length - 1].charAt(0) : fullName.substring(0, 2);
		avatarButton.textContent = initialsText.toUpperCase();
	}

	var menu = document.createElement('div');
	menu.id = 'backend-dashboard-account-menu';
	menu.className = 'backend-dashboard-menu';
	menu.setAttribute('role', 'menu');
	menu.setAttribute('aria-label', 'Account menu');

	var userInfo = document.createElement('div');
	userInfo.className = 'backend-dashboard-user-info';
	var userName = fullName;
	var userEmail = frappe.session.user_email || frappe.session.user;
	var nameEl = document.createElement('strong');
	nameEl.className = 'backend-dashboard-user-name';
	nameEl.textContent = frappe.utils.escape_html(userName);
	var emailEl = document.createElement('span');
	emailEl.className = 'backend-dashboard-user-email';
	emailEl.textContent = frappe.utils.escape_html(userEmail);
	var roleEl = document.createElement('span');
	roleEl.className = 'backend-dashboard-user-role';
	roleEl.textContent = frappe.utils.escape_html(role);
	userInfo.appendChild(nameEl);
	userInfo.appendChild(emailEl);
	userInfo.appendChild(roleEl);
	menu.appendChild(userInfo);

	var mobileLanguageWrap = document.createElement('div');
	mobileLanguageWrap.className = 'backend-dashboard-language-mobile';
	var mobileLanguageLabel = document.createElement('span');
	mobileLanguageLabel.className = 'backend-dashboard-language-mobile-label';
	mobileLanguageLabel.textContent = 'Language';
	var mobileLanguage = window.backendDashboardLanguageTranslator.attach(document.createElement('select'));
	mobileLanguageWrap.appendChild(mobileLanguageLabel);
	mobileLanguageWrap.appendChild(mobileLanguage);
	menu.appendChild(mobileLanguageWrap);

	function closeMenu() {
		menu.classList.remove('is-open');
		avatarButton.setAttribute('aria-expanded', 'false');
		document.removeEventListener('pointerdown', onDocumentPointerDown, true);
		document.removeEventListener('keydown', onDocumentKeyDown, true);
		window.removeEventListener('blur', closeMenu);
		if (iframeWindow) {
			iframeWindow.removeEventListener('mousedown', closeMenu, true);
		}
		if (iframe) {
			iframe.removeEventListener('load', bindIframe);
		}
		if (frappe.router && frappe.router.jq) {
			frappe.router.jq.off('change.backendDashboardTopbar', onRouterChange);
		}
	}

	function onRouterChange() {
		closeMenu();
	}

	function onDocumentPointerDown(event) {
		if (!menu.contains(event.target) && !avatarButton.contains(event.target)) {
			closeMenu();
		}
	}

	function onDocumentKeyDown(event) {
		if (event.key === 'Escape') {
			closeMenu();
			avatarButton.focus();
		} else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
			closeMenu();
		} else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && menu.classList.contains('is-open')) {
			var items = menu.querySelectorAll('[role="menuitem"]');
			var currentIndex = -1;
			for (var i = 0; i < items.length; i++) {
				if (items[i] === document.activeElement) {
					currentIndex = i;
					break;
				}
			}
			if (items.length) {
				event.preventDefault();
				var nextIndex = event.key === 'ArrowDown' ? currentIndex + 1 : currentIndex - 1;
				if (nextIndex < 0) {
					nextIndex = items.length - 1;
				} else if (nextIndex >= items.length) {
					nextIndex = 0;
				}
				items[nextIndex].focus();
			}
		}
	}

	function bindIframe() {
		if (iframeWindow) {
			iframeWindow.removeEventListener('mousedown', closeMenu, true);
		}
		iframeWindow = iframe.contentWindow;
		if (iframeWindow) {
			iframeWindow.addEventListener('mousedown', closeMenu, true);
		}
	}

	var iframe = main.querySelector('iframe');
	var iframeWindow = null;

	function addMenuItem(label, action) {
		var item = document.createElement('button');
		item.type = 'button';
		item.className = 'backend-dashboard-menu-item';
		item.setAttribute('role', 'menuitem');
		item.textContent = label;
		item.addEventListener('click', function () {
			closeMenu();
			action();
		});
		menu.appendChild(item);
	}

	function toggleTheme() {
		if (!frappe.ui || !frappe.ui.ThemeSwitcher) {
			return;
		}
		var currentTheme = window.backendDashboardThemeSync
			? window.backendDashboardThemeSync.resolve()
			: document.documentElement.getAttribute('data-theme') || 'light';
		var nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
		if (!frappe.theme_switcher) {
			frappe.theme_switcher = new frappe.ui.ThemeSwitcher();
		}
		frappe.theme_switcher.toggle_theme(nextTheme);
	}

	addMenuItem('Edit Profile', function () {
		if (frappe.ui && frappe.ui.toolbar && frappe.ui.toolbar.route_to_user) {
			frappe.ui.toolbar.route_to_user();
		}
	});
	addMenuItem('Logout', function () {
		frappe.app.logout();
	});

	theme.addEventListener('click', function () {
		toggleTheme();
	});

	avatarButton.addEventListener('click', function () {
		if (menu.classList.contains('is-open')) {
			closeMenu();
			return;
		}
		menu.classList.add('is-open');
		avatarButton.setAttribute('aria-expanded', 'true');
		document.addEventListener('pointerdown', onDocumentPointerDown, true);
		document.addEventListener('keydown', onDocumentKeyDown, true);
		window.addEventListener('blur', closeMenu);
		if (iframe) {
			iframe.addEventListener('load', bindIframe);
			bindIframe();
		}
		if (frappe.router && frappe.router.init) {
			if (!frappe.router.jq) {
				frappe.router.init();
			}
			if (frappe.router.jq) {
				frappe.router.jq.on('change.backendDashboardTopbar', onRouterChange);
			}
		}
	});

	search.addEventListener('click', function () {
		closeMenu();
		if (frappe.search && frappe.search.open_awesomebar_from_global_search_shortcut) {
			frappe.search.open_awesomebar_from_global_search_shortcut();
		} else {
			var searchButton = document.querySelector('#navbar-modal-search');
			if (searchButton) {
				searchButton.click();
			}
		}
	});

	var language = window.backendDashboardLanguageTranslator.attach(document.createElement('select'));
	language.classList.add('backend-dashboard-language-desktop');

	actions.appendChild(language);
	actions.appendChild(theme);
	actions.appendChild(avatarButton);
	bar.appendChild(leading);
	bar.appendChild(search);
	bar.appendChild(actions);
	bar.appendChild(menu);
	main.insertBefore(bar, main.firstChild);

	window.backendDashboardThemeSync.attach(iframe, bar, theme);
};
