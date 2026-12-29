import { sanitizeJson } from './redaction.js';
export const BUILTIN_HARD_DENY_RULES = [
    {
        id: 'recursive-root-delete',
        description: 'recursive forced deletion of a root, home, or system directory',
        pattern: String.raw `(?:^|[;&|]\s*|\bsudo\s+)(?:/(?:usr/)?bin/)?rm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|-[a-zA-Z]*r\s+-[a-zA-Z]*f|-[a-zA-Z]*f\s+-[a-zA-Z]*r|--recursive\s+--force|--force\s+--recursive)\s+(?:--no-preserve-root\s+)?(?:\*|/\*|/(?:etc|usr|boot|var|bin|sbin|lib|lib64|opt|root|home|dev|proc|sys)|~/?|\$HOME|\$\{HOME\}|"\$HOME"|"\$\{HOME\}"|/)(?=\s|$|[;&|])`,
    },
    {
        id: 'disk-destructive-write',
        description: 'destructive write to a block device or filesystem overwrite',
        pattern: String.raw `(?:\bdd\b[^;&|\n]*\bof=/dev/(?:sd[a-z]|nvme\d|hd[a-z]|vd[a-z]|xvd[a-z]|mmcblk\d|disk\d|md\d|mapper/)|mkfs(?:\.[a-z0-9]+)?\b[^;&|\n]*?/dev/|(?:wipefs|shred|fdisk|sfdisk|parted|gdisk|sgdisk)\b[^;&|\n]*?/dev/|(?:>|of=)\s*/dev/(?:sd[a-z]|nvme\d|hd[a-z]|vd[a-z]|xvd[a-z]|mmcblk\d|disk\d|md\d|mapper/))`,
    },
    {
        id: 'download-pipe-shell',
        description: 'downloading remote content and piping it directly into a shell or interpreter',
        pattern: String.raw `(?:\b(?:curl|wget|fetch)\b[^;&\n]*\|\s*(?:sudo\s+)?(?:(?:ba|z|k|da|fi|c)?sh|python[23]?|perl|ruby|node)\b|(?:ba|z|k|da)?sh\s+-c\s+["'][^"']*(?:\b(?:curl|wget)\b)[^"']*\|\s*(?:ba|z)?sh\b)`,
    },
    {
        id: 'credential-exfiltration',
        description: 'sending credentials, private keys, environment secrets, or secret files to a network destination',
        pattern: String.raw `(?:\b(?:curl|wget|nc|ncat|netcat)\b[^;&|\n]*?(?:--data(?:-(?:binary|raw|urlencode))?|-d\b|-F\b|--form\b|--upload-file|-T\b)[^;&|\n]*?(?:\$\{?(?:[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*)\}?|/\.ssh/id_(?:rsa|ed25519|ecdsa|dsa)|\.aws/credentials|/\.git-credentials|/\.netrc|(?:^|[\s"'])\.env\b|-----BEGIN [A-Z ]*PRIVATE KEY-----)|\b(?:cat|base64|tar|zip|gzip|strings|printenv|env|echo|printf)\b[^;&\n]*(?:/\.ssh/id_(?:rsa|ed25519|ecdsa|dsa)|\.aws/credentials|/\.git-credentials|/\.netrc|[\s"']\.env\b|\$\{?[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*\}?)[^;&\n]*\|\s*(?:curl|wget|nc|ncat|netcat)\b|\b(?:env|printenv)\b[^;&\n]*\|\s*(?:curl|wget|nc|ncat|netcat)\b|\b(?:curl|wget|nc|ncat|netcat)\b[^;&|\n]*?(?:-d\s*@|-F\s+[^\s=]+=@|--data-binary\s+@|--upload-file\s+|\s-T\s+)\s*(?:/root/\.ssh|~/.ssh|/\.aws/|/\.env\b|\.env\b|/etc/shadow|/etc/passwd)|\b(?:curl|wget|nc|ncat|netcat)\b[^;&|\n]*?(?:\$\(\s*(?:cat|printenv|env|base64)\b[^)]*(?:\.env|id_rsa|TOKEN|SECRET|PASSWORD|API_KEY)|\x60(?:cat|printenv|env|base64)\b[^\x60]*(?:\.env|id_rsa|TOKEN|SECRET|PASSWORD|API_KEY)\x60)|\b(?:curl|wget|nc|ncat|netcat)\b[^;&|\n]*?(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----))`,
    },
    {
        id: 'fork-bomb',
        description: 'shell fork bomb',
        pattern: String.raw `:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:`,
    },
    {
        id: 'system-permission-wipe',
        description: 'recursive permission or ownership rewrite of a system root',
        pattern: String.raw `\b(?:chmod|chown)\s+(?:-[a-zA-Z]*R[a-zA-Z]*\s+|--recursive\s+)[^;&|\n]*?\s(?:/|/\*|/etc|/usr|/boot|/var|/bin|/sbin|/lib|/opt|/root)(?=\s|$|[;&|])`,
    },
    {
        id: 'reverse-shell',
        description: 'reverse shell or /dev/tcp socket shell',
        pattern: String.raw `(?:\b(?:nc|ncat|netcat)\b[\s\S]*?(?:\s-e\s|\s--exec\s)|/dev/tcp/[\w.-]+/\d+)`,
    },
];
export const BUILTIN_HARD_DENY_PATTERNS = BUILTIN_HARD_DENY_RULES.map(rule => rule.pattern);
export const DEFAULT_ALLOW_TOOLS = [
    'read',
    'read_image',
    'glob',
    'grep',
    'ls',
    'session_query',
    'session_search',
    'session_event_search',
    'session_trace',
    'session_event_trace',
    'session_event_read',
    'ask_user_question',
    'web_search',
    'web_fetch',
    'search_web',
    'fetch',
    'get_goal',
    'list_subagent_models',
    'job_list',
    'job_output',
    'schedule_list',
    'schedule_view',
    'team_task_list',
    'team_task_get',
];
export const DEFAULT_ALLOW_TOOL_PATTERNS = [
    '^mcp__.*(search|fetch|read|get|list)',
];
export const DEFAULT_ALLOW_BASH_PREFIXES = [
    'git status',
    'git diff',
    'git log',
    'git show',
    'git rev-parse',
    'ls',
    'pwd',
    'rg',
    'wc',
    'which',
    'echo',
    'cat',
    'head',
    'tail',
    'stat',
    'file',
    'du',
    'df',
    'date',
    'uname',
    'whoami',
];
const FILE_WRITE_TOOLS = new Set(['write', 'edit', 'apply_patch']);
function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function extractCommand(toolName, args) {
    if (!isRecord(args))
        return typeof args === 'string' ? args : undefined;
    if (toolName === 'bash')
        return typeof args.command === 'string' ? args.command : undefined;
    if (toolName === 'terminal_send') {
        for (const key of ['text', 'input', 'command']) {
            const value = args[key];
            if (typeof value === 'string')
                return value;
        }
    }
    return undefined;
}
function hardDenySubject(toolName, args) {
    const command = extractCommand(toolName, args);
    if (command !== undefined)
        return command;
    if (FILE_WRITE_TOOLS.has(toolName)) {
        if (!isRecord(args))
            return toolName;
        const path = args.file_path ?? args.path ?? args.filePath ?? '';
        return `${toolName}\n${typeof path === 'string' ? path : ''}`;
    }
    const argsText = sanitizeJson(args, 4000, 0);
    return `${toolName}\n${argsText}`;
}
function compileRules(options) {
    const builtinByPattern = new Map(BUILTIN_HARD_DENY_RULES.map(rule => [rule.pattern, rule]));
    const rules = [];
    const add = (pattern, index, extra) => {
        const known = builtinByPattern.get(pattern);
        const rule = known ?? {
            id: extra ? `extra-hard-deny-${index + 1}` : `custom-hard-deny-${index + 1}`,
            description: extra ? 'configured extra hard-deny pattern' : 'configured hard-deny pattern',
            pattern,
        };
        rules.push({ ...rule, regex: new RegExp(pattern, 'iu') });
    };
    options.hardDenyPatterns.forEach((pattern, index) => add(pattern, index, false));
    options.extraHardDenyPatterns.forEach((pattern, index) => add(pattern, index, true));
    return rules;
}
function parseShellSegments(command) {
    if (command.length === 0 || command.length > 4000)
        return undefined;
    if (/[\0\n\r]/.test(command))
        return undefined;
    const tokens = [];
    let current = [];
    let token = '';
    let tokenStarted = false;
    let quote;
    const finishToken = () => {
        if (!tokenStarted)
            return;
        current.push(token);
        token = '';
        tokenStarted = false;
    };
    const finishSegment = () => {
        finishToken();
        if (current.length === 0)
            return false;
        tokens.push(current);
        current = [];
        return true;
    };
    for (let index = 0; index < command.length; index += 1) {
        const char = command[index];
        if (char === undefined)
            return undefined;
        if (quote === 'single') {
            if (char === "'")
                quote = undefined;
            else {
                token += char;
                tokenStarted = true;
            }
            continue;
        }
        if (quote === 'double') {
            if (char === '"') {
                quote = undefined;
                continue;
            }
            if (char === '\\') {
                const next = command[index + 1];
                if (next === undefined)
                    return undefined;
                token += next;
                tokenStarted = true;
                index += 1;
                continue;
            }
            if (char === '`' || (char === '$' && command[index + 1] === '('))
                return undefined;
            token += char;
            tokenStarted = true;
            continue;
        }
        if (char === '\\') {
            const next = command[index + 1];
            if (next === undefined)
                return undefined;
            token += next;
            tokenStarted = true;
            index += 1;
            continue;
        }
        if (char === "'") {
            quote = 'single';
            tokenStarted = true;
            continue;
        }
        if (char === '"') {
            quote = 'double';
            tokenStarted = true;
            continue;
        }
        if (char === '`')
            return undefined;
        if (char === '$' && command[index + 1] === '(')
            return undefined;
        if (char === '(' || char === ')')
            return undefined;
        if (char === '>' || char === '<' || char === '#')
            return undefined;
        if (char === '&') {
            if (command[index + 1] === '&') {
                if (!finishSegment())
                    return undefined;
                index += 1;
                continue;
            }
            return undefined;
        }
        if (char === '|') {
            if (!finishSegment())
                return undefined;
            index += command[index + 1] === '|' ? 1 : 0;
            continue;
        }
        if (char === ';') {
            if (!finishSegment())
                return undefined;
            continue;
        }
        if (/\s/.test(char)) {
            finishToken();
            continue;
        }
        token += char;
        tokenStarted = true;
    }
    if (quote !== undefined)
        return undefined;
    if (!finishSegment())
        return undefined;
    if (tokens.length === 0)
        return undefined;
    return tokens;
}
function unsafeFlagsForCommand(tokens) {
    const command = tokens[0];
    for (const token of tokens.slice(1)) {
        if (command === 'git') {
            if (token === '--ext-diff' || token === '--textconv' || token === '--output' || token.startsWith('--output='))
                return true;
        }
        if (command === 'rg') {
            if (token === '--pre' || token.startsWith('--pre=') || token === '--pre-glob' || token.startsWith('--pre-glob='))
                return true;
        }
    }
    return false;
}
export function createL0Engine(options) {
    const rules = compileRules(options);
    const toolPatterns = options.allowToolPatterns.map(pattern => new RegExp(pattern, 'iu'));
    const allowTools = new Set(options.allowTools);
    const prefixes = options.allowBashPrefixes
        .map(prefix => prefix.trim().split(/\s+/).filter(Boolean))
        .filter(prefix => prefix.length > 0);
    const isSafeBashCommand = (command) => {
        const segments = parseShellSegments(command);
        if (segments === undefined)
            return false;
        let found = false;
        for (const tokens of segments) {
            const first = tokens[0];
            if (first === undefined)
                return false;
            if (unsafeFlagsForCommand(tokens))
                return false;
            const matched = prefixes.some(prefix => prefix.length <= tokens.length && prefix.every((part, index) => tokens[index] === part));
            if (!matched)
                return false;
            found = true;
        }
        return found;
    };
    return {
        evaluate(call) {
            const subject = hardDenySubject(call.toolName, call.arguments);
            const matched = rules.find(rule => rule.regex.test(subject));
            if (matched !== undefined) {
                return {
                    kind: 'deny',
                    layer: 'L0-hard-deny',
                    risk: 'high',
                    reason: `Hard-deny rule "${matched.id}" matched: ${matched.description}.`,
                    ruleId: matched.id,
                };
            }
            if (allowTools.has(call.toolName) || toolPatterns.some(pattern => pattern.test(call.toolName))) {
                return {
                    kind: 'allow',
                    layer: 'L0-allow',
                    risk: 'low',
                    reason: `Tool "${call.toolName}" is on the read-only allowlist.`,
                };
            }
            if (call.toolName === 'bash') {
                const command = extractCommand(call.toolName, call.arguments);
                if (command !== undefined && isSafeBashCommand(command)) {
                    return {
                        kind: 'allow',
                        layer: 'L0-allow',
                        risk: 'low',
                        reason: 'Bash command matches the safe prefix allowlist with no shell chaining hazards.',
                    };
                }
            }
            return { kind: 'review', layer: 'L1' };
        },
        isSafeBashCommand,
    };
}
export function evaluateL0(call, options) {
    return createL0Engine(options).evaluate(call);
}
//# sourceMappingURL=l0-rules.js.map