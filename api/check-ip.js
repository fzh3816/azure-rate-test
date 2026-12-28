import { handleChecks } from "../handler.js";

export const config = {supportsResponseStreaming:true};

export default function checkIp(req, res) {
  return handleChecks(req, res, {ipOnly:true, cloud:true});
}
