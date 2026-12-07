import handler from "vinext/server/fetch-handler";
import { dashboard } from '../lib/dashboard/server.js';
import { remoteMcp } from '../lib/dashboard/remote-mcp.js';
import {accessCodeMcp,accessCodeAdmin} from '../lib/dashboard/access-codes.js';
import accessCodesPage from '../lib/dashboard/access-codes-page.js';
import equipmentPage from '../lib/dashboard/equipment-page.js';
import {equipmentMedia} from '../lib/dashboard/equipment-media.js';
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const equipmentImage=await equipmentMedia(request,env);if(equipmentImage)return equipmentImage;
    if(new URL(request.url).pathname==='/equipment' && request.method==='GET')return new Response(equipmentPage,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
    if(new URL(request.url).pathname==='/connections' && request.method==='GET') return new Response(accessCodesPage,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
    const codeResponse=await accessCodeMcp(request,env,dashboard) || await accessCodeAdmin(request,env);
    if(codeResponse)return codeResponse;
    const remoteResponse = await remoteMcp(request, env, dashboard);
    if (remoteResponse) return remoteResponse;
    const dashboardResponse = await dashboard(request, env);
    if (dashboardResponse) return dashboardResponse;
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
