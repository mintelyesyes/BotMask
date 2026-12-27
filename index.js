(function () {
    const storage = vendetta.plugin.storage;
    const VERSION = "0.4.0";
    const changed = new Map(); // user record -> original values
    const status = { users: false, chat: false, friends: false };
    let unpatches = [];
    let users = null;

    // Each entry is an ID, optionally followed by :f to also show it as a friend.
    function entries() {
        return String(storage.userIds || "").split(/[\s,;]+/)
            .map(entry => entry.match(/^(\d{17,20})(:f)?$/i)).filter(Boolean);
    }

    function selectedIds() {
        return new Set(entries().map(match => match[1]));
    }

    function isFakeFriend(id) {
        return entries().some(match => match[1] === id && match[2]);
    }

    // Flag the record itself, so every screen holding it sees a normal user.
    function unbot(user) {
        if (user && user.bot && selectedIds().has(user.id)) {
            changed.set(user, { bot: user.bot, discriminator: user.discriminator });
            user.bot = false;
            user.discriminator = "0"; // new username format, without #1234
        }
        return user;
    }

    function restore() {
        for (const [user, original] of changed) Object.assign(user, original);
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
            note("Enter user IDs, separated by commas or new lines. Add :f after an ID to show it as a friend. Changes are only visible on this device."),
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
                " | chat: " + (status.chat ? "OK" : "FAILED") +
                " | friends: " + (status.friends ? "OK" : "FAILED"))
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

            const relationships = vendetta.metro.findByStoreName("RelationshipStore");
            const type = patch("after", "getRelationshipType", relationships, ([id], result) => isFakeFriend(id) ? 1 : result);
            const friend = patch("after", "isFriend", relationships, ([id], result) => isFakeFriend(id) ? true : result);
            status.friends = type || friend;

            if (!status.users && !status.chat) throw new Error("BotMask: nothing could be patched");
            refresh();
        },
        onUnload,
        settings: Settings
    };
})()
