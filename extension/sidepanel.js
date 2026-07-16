export const CAPTURE_ORIGINS = ["http://*/*", "https://*/*"];
export const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);

export function captureElements(root = document) {
  return Object.fromEntries([
    ["openParameterTool", "open-parameter-tool"], ["captureStatus", "capture-status"],
    ["startCapture", "start-capture"], ["refreshCapture", "refresh-capture"],
    ["pauseCapture", "pause-capture"], ["clearCapture", "clear-capture"],
    ["permissionState", "permission-state"], ["requestSearch", "request-search"],
    ["statusFilter", "status-filter"],
    ["requestCount", "request-count"], ["requestList", "request-list"],
    ["emptyState", "empty-state"], ["requestDetail", "request-detail"],
    ["requestDetailContent", "request-detail-content"], ["copyRequestUrl", "copy-request-url"],
    ["copyRequestCurl", "copy-request-curl"], ["editRequestParams", "edit-request-params"],
    ["notice", "notice"],
  ].map(([name, id]) => [name, root.getElementById(id)]));
}
