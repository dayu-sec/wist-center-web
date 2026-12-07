import { APPROVER_PACKAGE_PUSH_ACTION, jsonUpgradeSpec } from "../api";
import { PackagePushPanel } from "./PackagePushPanel";
import { APPROVER_PACKAGE_COMPONENTS } from "./releaseComponents";

/** 只发这一个组件：中心托管的 `wist-approve` 三平台包。 */
const COMPONENT = APPROVER_PACKAGE_COMPONENTS[0];

/**
 * 审批终端包下发：把**已托管**的 `wist-approve` 包交给选定网关的「审批终端安装包」管理。
 *
 * 与 Agent 包下发同构：中心只表达意图，gwlinkd 取包并环回交付网关；网关只托管，
 * 审批人之后从网关下载安装。计划本体仍是通用灰度发布计划
 * （`action = push-approver-package`），批准 / 推进 / 逐台进度复用「发布执行」页。
 */
export function ApproverPackagePushPanel() {
  return (
    <PackagePushPanel
      action={APPROVER_PACKAGE_PUSH_ACTION}
      component={COMPONENT}
      title="创建审批终端包下发计划"
      subtitle="选一个已托管的 wist-approve 版本；中心把三平台包交给网关的「审批终端安装包」管理，审批人之后从网关下载。"
      versionLabel="审批终端版本（wist-approve）"
      buildSpec={(component, version) =>
        jsonUpgradeSpec([{ component, targetVersion: version }])
      }
    />
  );
}
