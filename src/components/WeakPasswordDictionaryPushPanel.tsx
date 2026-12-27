import { WEAK_PASSWORD_DICTIONARY_PUSH_ACTION, jsonUpgradeSpec } from "../api";
import { PackagePushPanel } from "./PackagePushPanel";
import { WEAK_PASSWORD_PACKAGE_COMPONENTS } from "./releaseComponents";

/** 只发这一个组件：中心托管的 `wist-weak-passwords` 独立字典库。 */
const COMPONENT = WEAK_PASSWORD_PACKAGE_COMPONENTS[0];

/**
 * 弱口令字典下发：把**已托管**的 `wist-weak-passwords` 字典包交给选定网关。
 *
 * 与审批终端包下发同构：中心只表达意图，gwlinkd 取包并环回交付网关；网关校验后把它切为
 * 弱口令调查使用的当前生效字典（不重建网关）。计划本体仍是通用灰度发布计划
 * （`action = push-weak-password-dictionary`），批准 / 推进 / 逐台进度复用「发布执行」页。
 */
export function WeakPasswordDictionaryPushPanel() {
  return (
    <PackagePushPanel
      action={WEAK_PASSWORD_DICTIONARY_PUSH_ACTION}
      component={COMPONENT}
      title="创建弱口令字典下发计划"
      subtitle="选一个已托管的 wist-weak-passwords 版本；中心把字典包交给选定网关，网关校验后切为弱口令调查当前生效字典（不重建网关）。"
      versionLabel="弱口令字典版本（wist-weak-passwords）"
      buildSpec={(component, version) =>
        jsonUpgradeSpec([{ component, targetVersion: version }])
      }
    />
  );
}
