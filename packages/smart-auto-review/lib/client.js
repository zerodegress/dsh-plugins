window.__ModuleLoader__.load({
  id: "@zerodegress/dsh-smart-auto-review",
  factory() {
    var module = { exports: {} }
    var exports = module.exports
const NS = 'smartAutoReview'

const en = {
  'auto.label': 'Auto',
  'auto.badge': 'SMART',
  'auto.description': 'Reviews every tool call before it runs with deterministic rules and a dedicated reviewer model, then automatically blocks dangerous actions.',
  'auto.confirm.title': 'Enable Auto permission (smart review)?',
  'auto.confirm.description': 'With Auto mode enabled, tool calls run without asking for your confirmation. Deterministic rules and a separate model review each call first, blocking dangerous actions while allowing safe ones directly. Automated review is not foolproof and can still miss unsafe actions.',
  'auto.confirm.acknowledge': 'I understand these risks and want to continue',
  'auto.confirm.enable': 'Enable Auto',
}

const zh = {
  'auto.label': '自动',
  'auto.badge': '智能',
  'auto.description': '运行前由确定性规则与独立审查模型逐次判断每个工具调用，自动拦截危险操作。',
  'auto.confirm.title': '启用自动权限（智能审查）？',
  'auto.confirm.description': '开启自动模式后，工具调用不会向你请求确认，而是先由确定性规则与独立模型逐次审查，自动拦截危险操作并直接执行安全操作。自动审查并非万无一失，仍可能漏掉危险操作。',
  'auto.confirm.acknowledge': '我已了解这些风险，并愿意继续',
  'auto.confirm.enable': '启用自动模式',
}

exports.inject = []

exports.apply = function apply(ctx) {
  ctx.inject(['locale', 'permissionModes'], function (scope) {
    scope.effect(function () {
      return scope.locale.register(NS, { en: en, zh: zh })
    }, 'smart-auto-review: locale')
    const t = scope.locale.bind(NS)
    scope.effect(function () {
      return scope.permissionModes.register('auto', function () {
        return {
          label: t('auto.label'),
          badge: t('auto.badge'),
          description: t('auto.description'),
          confirmation: {
            title: t('auto.confirm.title'),
            description: t('auto.confirm.description'),
            acknowledgeLabel: t('auto.confirm.acknowledge'),
            confirmLabel: t('auto.confirm.enable'),
          },
        }
      })
    }, 'smart-auto-review: auto mode presentation')
  })
}
    return module.exports
  },
  meta: () => ({}),
})
