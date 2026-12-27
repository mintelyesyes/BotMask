(function () {
    const pluginStore = vendetta.plugin.storage;
    let unpatches = [];
    const viewCache = new WeakMap();

    function selectedIds() {
        return new Set(String(pluginStore.userIds || "").split(/[\s,;]+/).map(id => id.trim()).filter(id => /^\d{17,20}$/.test(id)));
    }

    function displayView(source) {
        if (!source || typeof source !== "object") return source;
        const cached = viewCache.get(source);
        if (cached) return cached;
        const view = Object.create(Object.getPrototypeOf(source));
        for (const key of Reflect.ownKeys(source)) {
            if (key === "bot") continue;
            const descriptor = Object.getOwnPropertyDescriptor(source, key);
            if (descriptor) Object.defineProperty(view, key, descriptor);
        }
        Object.defineProperty(view, "bot", {
            value: false,
            writable: true,
            configurable: true,
            enumerable: true
        });
        viewCache.set(source, view);
        return view;
    }

    function maybeMask(value, id) {
        if (!value || typeof id !== "string" || !selectedIds().has(id)) return value;
        return displayView(value);
    }

    function addPatch(store, method, callback) {
        if (!store || typeof store[method] !== "function") return false;
        const unpatch = vendetta.patcher.after(method, store, callback);
        if (typeof unpatch === "function") unpatches.push(unpatch);
        return typeof unpatch === "function";
    }

    function stop() {
        for (const unpatch of unpatches.splice(0)) {
            try { unpatch(); } catch (error) { vendetta.logger.warn("BotMask: failed to remove patch", error); }
        }
    }

    function SettingsComponent() {
        const React = vendetta.metro.common.React;
        const RN = vendetta.metro.common.ReactNative;
        // Local state makes the text box redraw as you type.
        const [text, setText] = React.useState(String(pluginStore.userIds || ""));
        return React.createElement(RN.View, { style: { padding: 16, gap: 10 } },
            React.createElement(RN.Text, { style: { color: "#b5bac1", fontSize: 14 } },
                "Enter exact Discord user IDs, separated by commas or new lines. This only changes supported views on this device."),
            React.createElement(RN.TextInput, {
                value: text,
                onChangeText: value => { setText(value); pluginStore.userIds = value; },
                placeholder: "123456789012345678",
                placeholderTextColor: "#80848e",
                multiline: true,
                autoCapitalize: "none",
                autoCorrect: false,
                style: { minHeight: 110, padding: 12, borderRadius: 8, color: "#f2f3f5", backgroundColor: "#1e1f22", textAlignVertical: "top" }
            }),
            React.createElement(RN.Text, { style: { color: "#949ba4", fontSize: 12 } },
                "Bot status, account records, username history, and what other people see are not changed.")
        );
    }

    return {
        onLoad() {
            const users = vendetta.metro.findByStoreName("UserStore");
            const profiles = vendetta.metro.findByStoreName("UserProfileStore");
            let patched = 0;

            if (addPatch(users, "getUser", ([id], user) => maybeMask(user, id))) patched++;
            if (addPatch(profiles, "getUserProfile", ([id], profile) => {
                if (!profile || typeof id !== "string" || !selectedIds().has(id)) return profile;
                const maskedProfile = maybeMask(profile, id);
                if (profile.user && typeof profile.user === "object") {
                    const maskedUser = maybeMask(profile.user, id);
                    if (maskedUser !== profile.user) return { ...maskedProfile, user: maskedUser };
                }
                return maskedProfile;
            })) patched++;

            // Chat messages build their APP tag separately, when each row is generated.
            const RowManager = vendetta.metro.findByName("RowManager");
            if (addPatch(RowManager && RowManager.prototype, "generate", ([data], row) => {
                const id = data && data.message && data.message.author && data.message.author.id;
                if (row && row.message && typeof id === "string" && selectedIds().has(id)) {
                    for (const key of ["tagText", "tagType", "tagTextColor", "tagBackgroundColor", "tagVerified"]) delete row.message[key];
                }
            })) patched++;
            else vendetta.logger.warn("BotMask: could not patch chat rows");

            if (!patched) throw new Error("Could not find Discord user/profile stores. Endcord may have changed.");
            vendetta.logger.info("BotMask started; display overrides are local only.");
        },
        onUnload: stop,
        settings: SettingsComponent
    };
})()
