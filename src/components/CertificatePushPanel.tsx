import { CERTIFICATE_PUSH_ACTION, jsonUpgradeSpec } from "../api";
import { PackagePushPanel } from "./PackagePushPanel";
import { CERTIFICATE_PUSH_KINDS } from "./releaseComponents";

/**
 * 证书下发：把中心当前的**公开证书**（CA 根）按类型下发给选定网关。
 *
 * 与包下发同一条灰度发布计划：`action = push-certificate`，gwlinkd 核对证书指纹后落到
 * 宿主侧身份目录（`center-ca-g` → `gateway-client-ca.pem`；`center-ca-s` →
 * `control-center.pem`）。证书不是发布制品，所以这里没有版本可选：`spec` 只带证书类型，
 * 目标版本由中心在派发时按当前证书指纹填（`to_version`）。不含私钥 / 节点凭据。
 */
export function CertificatePushPanel() {
  return (
    <PackagePushPanel
      action={CERTIFICATE_PUSH_ACTION}
      title="创建证书下发计划"
      subtitle="选择要下发的中心公开证书；gwlinkd 核对指纹后落到宿主侧身份目录（不含私钥材料）。"
      versionLabel="证书类型"
      modeOptions={CERTIFICATE_PUSH_KINDS}
      modeNote="下发中心当前有效的公开证书；指纹由中心在派发时填入"
      buildSpec={(kind) => jsonUpgradeSpec([{ component: kind, targetVersion: "" }])}
    />
  );
}
