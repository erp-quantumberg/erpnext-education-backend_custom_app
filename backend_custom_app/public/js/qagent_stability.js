(function () {
	if (window.__backendDashboardQAgentStability) return;
	window.__backendDashboardQAgentStability = true;

	var OriginalMutationObserver = window.MutationObserver;
	if (!OriginalMutationObserver) return;

	function insideQAgent(record) {
		var target = record && record.target;
		return !!(target && target.closest && target.closest('#qagent-launcher-item'));
	}

	function protectQAgentFromTranslation() {
		var item = document.getElementById('qagent-launcher-item');
		if (!item) return;

		item.classList.add('notranslate');
		item.classList.add('goog-te-no-translate');
		item.setAttribute('translate', 'no');
		item.setAttribute('data-notranslate', '');
	}

	function filteredThrottledInject(callback) {
		return function (records, observer) {
			var outsideRecords = (records || []).filter(function (record) {
				return !insideQAgent(record);
			});

			// Q agent rebuilds its own contents. Rebuilds caused only by changes
			// inside its launcher should not schedule another rebuild.
			if (!outsideRecords.length) return;

			protectQAgentFromTranslation();
			callback(outsideRecords, observer);
		};
	}

	function PatchedMutationObserver(callback) {
		if (callback && callback.name === 'throttledInject') {
			return new OriginalMutationObserver(filteredThrottledInject(callback));
		}
		return new OriginalMutationObserver(callback);
	}

	PatchedMutationObserver.prototype = OriginalMutationObserver.prototype;
	window.MutationObserver = PatchedMutationObserver;

	function scheduleProtection() {
		window.setTimeout(protectQAgentFromTranslation, 250);
	}

	if (window.$) {
		$(document).on('app_ready.backendDashboardQAgentStability', scheduleProtection);
		$(document).on('page-change.backendDashboardQAgentStability', scheduleProtection);
		$(document).on('desktop_screen.backendDashboardQAgentStability', scheduleProtection);
	}

	scheduleProtection();
})();
