import { handleChecks } from "../handler.js";

export const config = {supportsResponseStreaming:true};

export default function checks(req, res) {
  return handleChecks(req, res, {ipOnly:false, cloud:true});
}
