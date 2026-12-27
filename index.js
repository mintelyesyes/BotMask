(function () {
    const storage = vendetta.plugin.storage;
    const VERSION = "0.3.0";
    const changed = new Map(); // user record -> original bot flag
    const status = { users: false, chat: false };
    let unpatches = [];
    let users = null;

    function selectedIds() {
        return new Set(String(storage.userIds || "").split(/[\s,;]+/).filter(id => /^\d{17,20}$/.test(id)));
    }

    // Flag the record itself, so every screen holding it sees a normal user.
    function unbot(user) {
        if (user && user.bot && selectedIds().has(user.id)) {
            changed.set(user, user.bot);
            user.bot = false;
        }
        return user;
    }

    function restore() {
        for (const [user, bot] of changed) user.bot = bot;
        changed.clear();
    }

    function refresh() {
        restore();
        if (users) for (const id of selectedIds()) unbot(users.getUser(id));
    }

    function patch(type, name, target, callback) {
        if (!target || typeof target[name] !== "function") return false;
        unpatches.push(vendetta.patcher[type](name, target, callback));
        return true;
    }

    function onUnload() {
        for (const unpatch of unpatches.splice(0)) unpatch();
        restore();
    }

    function Settings() {
        const React = vendetta.metro.common.React;
        const RN = vendetta.metro.common.ReactNative;
        const [text, setText] = React.useState(String(storage.userIds || ""));
        const note = value => React.createElement(RN.Text, { style: { color: "#949ba4", fontSize: 13 } }, value);
        return React.createElement(RN.View, { style: { padding: 16, gap: 10 } },
            note("Enter user IDs, separated by commas or new lines. Changes are only visible on this device."),
            React.createElement(RN.TextInput, {
                value: text,
                onChangeText: value => { setText(value); storage.userIds = value; refresh(); },
                placeholder: "123456789012345678",
                placeholderTextColor: "#80848e",
                multiline: true,
                autoCorrect: false,
                style: { minHeight: 110, padding: 12, borderRadius: 8, color: "#f2f3f5", backgroundColor: "#1e1f22" }
            }),
            note("Version " + VERSION + " | IDs read: " + selectedIds().size +
                " | users: " + (status.users ? "OK" : "FAILED") +
                " | chat: " + (status.chat ? "OK" : "FAILED"))
        );
    }

    return {
        onLoad() {
            users = vendetta.metro.findByStoreName("UserStore");
            status.users = patch("after", "getUser", users, (args, user) => { unbot(user); });

            const RowManager = vendetta.metro.findByName("RowManager");
            const proto = RowManager && RowManager.prototype;
            status.chat = patch("before", "generate", proto, ([data]) => {
                unbot(data && data.message && data.message.author);
            });
            patch("after", "generate", proto, ([data], row) => {
                const author = data && data.message && data.message.author;
                if (row && row.message && author && selectedIds().has(author.id)) {
                    for (const key of ["tagText", "tagType", "tagTextColor", "tagBackgroundColor", "tagVerified"]) delete row.message[key];
                }
            });

            if (!status.users && !status.chat) throw new Error("BotMask: nothing could be patched");
            refresh();
        },
        onUnload,
        settings: Settings
    };
})()
