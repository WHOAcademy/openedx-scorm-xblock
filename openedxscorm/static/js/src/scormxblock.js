function isAdaptLearningToolStatusCompleted(scormData, scormWindow) {
    var suspendData = scormData && scormData["cmi.suspend_data"];
    if (!suspendData) {
        return false;
    }

    var parsedSuspendData = null;
    if (typeof suspendData === "string") {
        try {
            parsedSuspendData = JSON.parse(suspendData);
        } catch (e) {
            return false;
        }
    } else if (typeof suspendData === "object") {
        parsedSuspendData = suspendData;
    } else {
        return false;
    }

    if (!parsedSuspendData || typeof parsedSuspendData.c !== "string") {
        return false;
    }

    try {
        return scormWindow.SCORMSuspendData.deserialize(parsedSuspendData.c)[0] === true;
    } catch (e) {
        return false;
    }
}

function ScormXBlock(runtime, element, settings) {

    // Fullscreen
    function initFullscreen() {
        const xblock = $(element).find(".scorm-xblock").get(0);
        // React to button clicks
        $(element).find("button.enter-fullscreen").on("click", function () {
            requestFullscreen(xblock);
        });
        $(element).find("button.exit-fullscreen").on("click", function () {
            exitFullscreen();
        });

        // React to ESC key
        // We are relying on older event names for backward compatibility
        // https://developer.mozilla.org/en-US/docs/Web/API/Document/fullscreenchange_event
        if (xblock.addEventListener) {
            const fullscreenChangeEvents = ['fullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange', 'webkitfullscreenchange'];
            fullscreenChangeEvents.forEach(function (eventName) {
                xblock.addEventListener(eventName, onFullscreenChange, false);
            });
        }
    }
    function requestFullscreen(elt) {
        if (elt.requestFullscreen) {
            elt.requestFullscreen();
        } else if (elt.mozRequestFullScreen) {
            elt.mozRequestFullScreen();
        } else if (elt.webkitRequestFullscreen) {
            elt.webkitRequestFullscreen(Element.ALLOW_KEYBOARD_INPUT);
        } else if (elt.msRequestFullscreen) {
            elt.msRequestFullscreen();
        }
    }
    function exitFullscreen() {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        } else if (document.mozCancelFullScreen) {
            document.mozCancelFullScreen();
        } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
        } else if (document.msExitFullscreen) {
            document.msExitFullscreen();
        }
    }
    function isFullscreen() {
        return Boolean(
            document.fullscreenElement ||
            document.webkitFullscreenElement ||
            document.mozFullScreenElement ||
            document.msFullscreenElement
        );
    }
    function onFullscreenChange(e) {
        if (isFullscreen()) {
            $(e.target).addClass("fullscreen-enabled");
            if (settings.block_height > screen.height) {
                $(e.target).css("height", screen.height);
            }
            // Override height and cover entire display in fullscreen
            $(e.target).find(".scorm-panel").css("height", "100%");
            $(e.target).find(".scorm-pane").css("height", "100%");
        } else {
            $(e.target).removeClass("fullscreen-enabled");
            // Revert back to custom height on fullscreen exit
            $(e.target).removeAttr("style");
            $(e.target).find(".scorm-panel").removeAttr("style");
            $(e.target).find(".scorm-pane").css("height", settings.block_height);
        }
        // This is required to trigger the actual content resize in some packages
        window.dispatchEvent(new Event('resize'));
}

    // Popup window
    function initPopupWindow() {
        if (!settings.popup_on_launch) {
            return;
        }
        var popupWindowName = "openedx-scorm-xblock";
        $(element).find(".scorm-xblock").addClass("can-popup");
        $(element).find(".scorm-xblock .popup-launcher").on("click", function (event) {
            var windowSpecs = "width=" + settings.popup_width + ",height=" + settings.popup_height;
            windowSpecs += "menubar=no,tollbar=no";
            var popupWindow = window.open(
                runtime.handlerUrl(element, 'popup_window'),
                popupWindowName, specs = windowSpecs
            );
            // Copy scorm API objects: scorm API calls will be redirected to this window
            popupWindow.API = window.API;
            popupWindow.API_1484_11 = window.API_1484_11;
            // Close popup when main window is closed
            // https://developer.mozilla.org/en-US/docs/Web/API/WindowEventHandlers/onbeforeunload
            window.addEventListener('beforeunload', function (e) {
                if (!popupWindow.closed) {
                    // We don't prompt user for confirmation
                    popupWindow.close();
                    e.returnValue = '';
                }
            });
        });
    }

    // Student reports
    var reportElement = $(element).find(".scorm-reports .report");
    function initReports() {
        if (reportElement.length === 0){
            return;
        }
        $(element).find("button.view-reports").on("click", function () {
            viewReports();
        });
        $(element).find("button.reload-report").on("click", function () {
            reloadReport();
        });
        // https://api.jqueryui.com/autocomplete/
        // note that we don't use $(...).autocomplete({}). That's because the lms has an obsolete
        // autocomplete jquery plugin which overrides the jquery.ui.autocomplete widget.
        // So we need to specify the widget namespace when we call "autocomplete"
        $.ui.autocomplete(
            {
                source: searchStudents,
                select: viewReport,
            }, $(element).find(".scorm-reports input.search-students")
        );
    }
    function searchStudents(request, response) {
        $.ajax({
            url: runtime.handlerUrl(element, 'scorm_search_students'),
            data: {
                'id': request.term
            },
        }).done(function (data) {
            if (data.length === 0) {
                noStudentFound()
            }
            response(data);
        }).fail(function () {
            noStudentFound()
            response([])
        });
    }
    function noStudentFound() {
        reportElement.html("no student found");
        $(element).find(".reload-report").addClass("reports-togglable-off");
    }
    function viewReports() {
        // Display reports on button click
        $(element).find(".reports-togglable").toggleClass("reports-togglable-off");
    }
    var studentId = null;
    function viewReport(event, ui) {
        studentId = ui.item.data.student_id;
        getReport(studentId);
    }
    function reloadReport() {
        getReport(studentId)
    }
    function getReport(studentId) {
        reportElement.html("loading...");
        var getReportUrl = runtime.handlerUrl(element, 'scorm_get_student_state');
        $.ajax({
            url: getReportUrl,
            data: {
                'id': studentId
            },
        }).done(function (data) {
            reportElement.html(renderjson.set_show_to_level(1)(data));
        }).fail(function () {
            reportElement.html("No data found");
        }).always(function () {
            $(element).find(".reload-report").removeClass("reports-togglable-off");
        });
    }

    // Flag to verify if navigation menu was used to change page
    var navigationClick = false;
        $(element).on("click",".navigation-title", function () {
            var path = $(this).attr('href');
            $(element).find('.scorm-embedded').attr('src', path);
            navigationClick = true;
         });
        
    // We only make calls to the get_value handler when absolutely required.
    // These calls are synchronous and they can easily clog the scorm display.
    var uncachedValues = [
        "cmi.core.lesson_status",
        "cmi.completion_status",
        "cmi.success_status",
        "cmi.core.score.raw",
        "cmi.score.raw",
        "cmi.score.scaled",
        "cmi.mode"
    ];
    // anonymous (pre-login VLE): LMS 403s their POSTs, so keep all cmi data client-side
    var isAnonymous = Boolean(settings.is_anonymous);
    function isUncached(cmi_element) {
        return uncachedValues.includes(cmi_element) && !isAnonymous;
    }
    if (isAnonymous) {
        // seed the values the get_value handler would have returned
        var anonymousDefaults = {
            "cmi.core.lesson_status": settings.lesson_status,
            "cmi.completion_status": settings.lesson_status,
            "cmi.success_status": settings.success_status,
            "cmi.core.score.raw": settings.lesson_score * 100,
            "cmi.score.raw": settings.lesson_score * 100,
            "cmi.score.scaled": settings.lesson_score,
            "cmi.mode": window.location.href.indexOf("preview") === -1 ? "normal" : "review"
        };
        Object.keys(anonymousDefaults).forEach(function (cmi_element) {
            if (!(cmi_element in settings.scorm_data)) {
                settings.scorm_data[cmi_element] = anonymousDefaults[cmi_element];
            }
        });
    }

    var getValueUrl = runtime.handlerUrl(element, 'scorm_get_value');
    var completionCheckTriggered = false;
    var GetValue = function (cmi_element) {
        if (cmi_element === "cmi.suspend_data" && !completionCheckTriggered) {
            var iframe = $(element).find(".scorm-embedded").get(0);
            var iframeWindow = iframe && iframe.contentWindow;
            var isCompletionRecovered = (
                isAdaptLearningToolStatusCompleted(settings.scorm_data, iframeWindow) ||
                settings.success_status === "passed"
            );
            if (isCompletionRecovered) {
                completionCheckTriggered = true;
                SetValue("cmi.completion_status", "completed");
            }
        }

        // Only make a call if navigation menu was not used
        // Otherwise the synchronous calls are blocked by chromium on page unload
        if (isUncached(cmi_element) && !navigationClick){
            var response = $.ajax({
                type: "POST",
                url: getValueUrl,
                contentType: "application/json",
                data: JSON.stringify({
                    'name': cmi_element,
                    'url': window.location.href
                }),
                async: false
            });
            navigationClick = false;
            return JSON.parse(response.responseText).value;
        } else if (cmi_element in settings.scorm_data) {
            navigationClick = false;
            return settings.scorm_data[cmi_element];
        }
        navigationClick = false;
        return "";
    };
    
    var setValueEvents = [];
    var processingSetValueEventsQueue = false;
    var setValuesUrl = runtime.handlerUrl(element, 'scorm_set_values');
    var SetValue = function (cmi_element, value) {
        SetValueAsync(cmi_element, value);
        return "true";
    }
    function SetValueAsync(cmi_element, value) {
        setValueEvents.push([cmi_element, value]);
        if (!processingSetValueEventsQueue) {
            // There is no running queue processor so we start one
            processSetValueQueueItems();
        }
    }
    function processSetValueQueueItems() {
        if (setValueEvents.length === 0) {
            // Exit if there is no event left in the queue
            processingSetValueEventsQueue = false;
            sendTerminate(false);
            return;
        }
        processingSetValueEventsQueue = true;
        var data = [];
        while (setValueEvents.length > 0) {
            params = setValueEvents.shift();
            cmi_element = params[0];
            value = params[1];
            if (!isUncached(cmi_element)) {
                // Update the local scorm data copy to fetch results faster with get_value
                settings.scorm_data[cmi_element] = value;
            }
            data.push({
                'name': cmi_element,
                'value': value
            })
        }
        if (isAnonymous) {
            // anonymous: nothing to persist
            processSetValueQueueItems();
            return;
        }
        $.ajax({
            type: "POST",
            url: setValuesUrl,
            contentType: "application/json",
            data: JSON.stringify(data),
            success: function (results) {
                for (var i = 0; i < results.length; i += 1) {
                    var result = results[i];
                    if (typeof result.grade != "undefined") {
                        // Properly display at most two decimals
                        $(element).find(".grade").html(Math.round(result.grade * 100) / 100);
                    }
                    $(element).find(".completion-status").html(result.completion_status);
                }
            },
            complete: function () {
                // Recursive call to itself
                processSetValueQueueItems();
            }
        });
    };

    // Added to fix MCM Score issue (ported from the scorm_v2 package).
    // Some packages report their score through window.lmsAPI instead of the
    // standard SCORM API, so we expose a minimal scoring bridge over SetValue/GetValue.
    // http://rustici-docs.s3.amazonaws.com/driver/Function-List.html#scoring
    var SetScore = function (intScore, intMaxScore, intMinScore) {
        if (settings.scorm_version == "SCORM_12") {
            SetValue("cmi.core.score.raw", intScore);
        } else {
            SetValue("cmi.score.raw", intScore);
        }
    };
    var GetScore = function () {
        if (settings.scorm_version == "SCORM_12") {
            return GetValue("cmi.core.score.raw");
        } else {
            return GetValue("cmi.score.raw");
        }
    };
    var CommitData = function () {
        return true;
    };

    // Session lifecycle. These calls let the LMS know that the learner started
    // and finished a SCORM session; they are only used for tracking purposes,
    // so their failure never interrupts the package.
    var initializeUrl = runtime.handlerUrl(element, 'scorm_initialize');
    var terminateUrl = runtime.handlerUrl(element, 'scorm_terminate');
    var terminatePending = false;

    var Initialize = function () {
        $.ajax({
            type: "POST",
            url: initializeUrl,
            data: "{}"
        });
    };

    function sendTerminate(synchronous) {
        if (!terminatePending) {
            return;
        }
        terminatePending = false;
        $.ajax({
            type: "POST",
            url: terminateUrl,
            data: "{}",
            async: !synchronous
        });
    }

    var Terminate = function () {
        terminatePending = true;
        // Packages write their final status and score right before
        // terminating, and those values are still on their way to the LMS in
        // the SetValue queue. Terminating before they land would report the
        // state of the previous batch, so we wait for the queue to drain.
        if (!processingSetValueEventsQueue) {
            sendTerminate(false);
        }
    };

    // The package terminated while the queue was still busy and the page is
    // going away before it drained. A synchronous request is the only one the
    // browser may still carry out, and some browsers drop it anyway, so the
    // terminate event is best-effort.
    window.addEventListener('pagehide', function () {
        sendTerminate(true);
    });

    $(function ($) {
        var trackSession = settings.tracking_enabled;
        initScorm(
            settings.scorm_version, GetValue, SetValue,
            trackSession ? Initialize : null, trackSession ? Terminate : null
        );
        initFullscreen();
        initPopupWindow();
        initReports();
        window.lmsAPI = {
            SetScore: SetScore,
            GetScore: GetScore,
            CommitData: CommitData,
        };
    });
}
