const {
    SlashCommandBuilder,
    MessageFlags,
    ModalBuilder,
    LabelBuilder,
    TextDisplayBuilder,
    TextInputBuilder,
    TextInputStyle,
    ColorPickerBuilder,
} = require("discord.js");
const { syncApplicationEmojis } = require("../../utils/emojiResolver");
const ROLE_CATEGORIES = require("../../data/role-categories");
const db = require("../../db");

let iconTableReady = null;
function ensureIconTable() {
    if (!iconTableReady) {
        iconTableReady = db
            .query(
                `CREATE TABLE IF NOT EXISTS custom_role_icons (
                    role_id TEXT PRIMARY KEY,
                    emoji TEXT NOT NULL
                )`,
            )
            .catch((err) => {
                iconTableReady = null;
                console.error("Failed to ensure custom_role_icons table:", err);
            });
    }
    return iconTableReady;
}

async function getSavedRoleIcon(roleId) {
    try {
        await ensureIconTable();
        const res = await db.query(
            "SELECT emoji FROM custom_role_icons WHERE role_id = $1",
            [roleId],
        );
        return res.rows[0]?.emoji || null;
    } catch (err) {
        console.error("Failed to read custom role icon:", err);
        return null;
    }
}

async function saveRoleIcon(roleId, emoji) {
    try {
        await ensureIconTable();
        await db.query(
            `INSERT INTO custom_role_icons (role_id, emoji)
             VALUES ($1, $2)
             ON CONFLICT (role_id) DO UPDATE SET emoji = EXCLUDED.emoji`,
            [roleId, emoji],
        );
    } catch (err) {
        console.error("Failed to save custom role icon:", err);
    }
}

async function deleteRoleIcon(roleId) {
    try {
        await ensureIconTable();
        await db.query("DELETE FROM custom_role_icons WHERE role_id = $1", [
            roleId,
        ]);
    } catch (err) {
        console.error("Failed to delete custom role icon:", err);
    }
}

const CUSTOM_ROLE_CATEGORY = ROLE_CATEGORIES.find(
    (c) => c.id === "custom_roles",
);
if (!CUSTOM_ROLE_CATEGORY) {
    throw new Error(
        'Missing "custom_roles" category in data/role-categories.js',
    );
}

const LOG_CHANNEL_ID = "1207983772398526504";

const STRINGS = {
    command: {
        name: "custom-role",
        description: "Command to create or edit your custom role.",
    },
    modals: {
        createTitle: "Create Custom Role",
        editTitle: "Edit Custom Role",
        name: {
            label: "Role Name",
            placeholder: "Enter role name",
        },
        primaryColor: {
            label: "Primary Color",
        },
        secondaryColor: {
            label: "Secondary Color",
            description:
                "Fill this if you want a gradient role. Clear color selection to revert to solid color role",
        },
        emoji: {
            label: "Role Icon",
            description:
                "Any global emoji or this server's emoji is allowed. Leave empty for no icon.",
            placeholder: "",
        },
        perksNotice: (isEditing, hasEnhancedStyles, hasIconsPerk) => {
            const lines = [];
            if (!hasEnhancedStyles) {
                lines.push(
                    isEditing
                        ? "**Gradient roles unavailable:** The server does not have Enhanced Role Styles enabled. Changing your primary color will erase any previously saved secondary color. Otherwise, any existing secondary color will be kept until the perk is available again"
                        : "**Gradient roles unavailable:** The server does not have Enhanced Role Styles enabled",
                );
            }
            if (!hasIconsPerk) {
                lines.push(
                    isEditing
                        ? "**Role icons unavailable:** The server must be Level 2 to set a new role icon. Clear the field to remove your current icon. Otherwise, any existing icon will be kept until the perk is available again"
                        : "**Role icons unavailable:** The server must be Level 2 to use role icons",
                );
            }
            return lines.join("\n");
        },
    },
    errors: {
        boosterOnly:
            "Custom role is a perk for server boosters. Please boost the server to use this command.",
        genericError: (msg) =>
            `An error occurred: ${msg}. If this persists, please contact an admin.`,
        tierTooLowForIcons:
            "Your server must be Boost Level 2 to use role icons.",
        customEmojiNotFound:
            "Could not find that custom emoji in this server or global emojis. Other server emojis are not supported.",
        noEditFieldsProvided:
            "You must provide a new name, a new color, an emoji, or select a field to clear.",
        iconFailed:
            "\n\n**Warning:** Failed to set role icon. The emoji provided appears to be invalid or unsupported.",
        iconRemoveFailed: "\n\n**Warning:** Failed to remove role icon.",
        gradientNotSupported:
            "\n\n**Warning:** Gradient could not be applied because the server does not have Enhanced Role Styles enabled yet.",
    },
    messages: {
        roleCreated: (roleId) =>
            `Your new custom role <@&${roleId}> has been created and assigned to you!`,
        roleUpdated: (roleId) =>
            `Your custom role <@&${roleId}> has been successfully updated!`,
        iconCustomSet:
            "\n\n**Role Icon:** Icon set to the selected custom emoji.",
        iconUnicodeSet: (emoji) => `\n\n**Role Icon:** Icon set to ${emoji}.`,
        iconCustomUpdated:
            "\n\n**Role Icon:** Icon updated to the selected custom emoji.",
        iconUnicodeUpdated: (emoji) =>
            `\n\n**Role Icon:** Icon updated to ${emoji}.`,
        iconRemoved: "\n\n**Role Icon:** Icon removed.",
        gradientApplied:
            "\n\n**Gradient Applied:** Gradient colors applied successfully!",
        auditReasonCreated: (tag) => `Custom role created for booster ${tag}`,
        auditReasonUpdated: (tag) => `Custom role updated for booster ${tag}`,
        logMessage: (memberMention, action, roleMention, emojiString) =>
            `Booster ${memberMention} has ${action} custom role ${roleMention}${emojiString ? ` with emoji ${emojiString} as icon` : ""}`,
    },
};

function buildCustomRoleModal(
    existingUserRole,
    savedCustomIcon = null,
    {
        hasEnhancedStyles = true,
        hasIconsPerk = true,
        showIconField = hasIconsPerk,
    } = {},
) {
    const isEditing = Boolean(existingUserRole);

    const modal = new ModalBuilder()
        .setCustomId("customRoleModal")
        .setTitle(
            isEditing ? STRINGS.modals.editTitle : STRINGS.modals.createTitle,
        );

    if (!hasEnhancedStyles || !hasIconsPerk) {
        modal.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                STRINGS.modals.perksNotice(
                    isEditing,
                    hasEnhancedStyles,
                    hasIconsPerk,
                ),
            ),
        );
    }

    const nameInput = new TextInputBuilder()
        .setCustomId("roleNameInput")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder(STRINGS.modals.name.placeholder)
        .setRequired(true)
        .setMaxLength(100);

    if (isEditing && existingUserRole.name) {
        nameInput.setValue(existingUserRole.name.slice(0, 100));
    }

    const nameLabel = new LabelBuilder()
        .setLabel(STRINGS.modals.name.label)
        .setTextInputComponent(nameInput);

    const primaryPicker = new ColorPickerBuilder()
        .setCustomId("rolePrimaryColor")
        .setRequired(false);

    if (isEditing) {
        const oldPrimary =
            existingUserRole.colors?.primaryColor ?? existingUserRole.color;
        if (oldPrimary > 0) {
            primaryPicker.setDefaultColor(oldPrimary);
        }
    }

    const primaryLabel = new LabelBuilder()
        .setLabel(STRINGS.modals.primaryColor.label)
        .setColorPickerComponent(primaryPicker);

    modal.addLabelComponents(nameLabel, primaryLabel);

    if (hasEnhancedStyles) {
        const secondaryPicker = new ColorPickerBuilder()
            .setCustomId("roleSecondaryColor")
            .setRequired(false);

        if (isEditing) {
            const oldSecondary =
                existingUserRole.colors?.secondaryColor ?? null;
            if (oldSecondary > 0) {
                secondaryPicker.setDefaultColor(oldSecondary);
            }
        }

        const secondaryLabel = new LabelBuilder()
            .setLabel(STRINGS.modals.secondaryColor.label)
            .setDescription(STRINGS.modals.secondaryColor.description)
            .setColorPickerComponent(secondaryPicker);

        modal.addLabelComponents(secondaryLabel);
    }

    if (showIconField) {
        const emojiInput = new TextInputBuilder()
            .setCustomId("roleEmojiInput")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(STRINGS.modals.emoji.placeholder)
            .setRequired(false)
            .setMaxLength(100);

        const existingEmojiValue = isEditing
            ? existingUserRole.unicodeEmoji || savedCustomIcon
            : null;
        if (existingEmojiValue) {
            emojiInput.setValue(existingEmojiValue.slice(0, 100));
        }

        const emojiLabel = new LabelBuilder()
            .setLabel(STRINGS.modals.emoji.label)
            .setDescription(STRINGS.modals.emoji.description)
            .setTextInputComponent(emojiInput);

        modal.addLabelComponents(emojiLabel);
    }

    return modal;
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName(STRINGS.command.name)
        .setDescription(STRINGS.command.description),

    async execute(interaction) {
        try {
            const { existingUserRole, upperPosition, member } =
                await findUserCustomRole(interaction);

            const hasCustomRoleAccess = (m) =>
                (CUSTOM_ROLE_CATEGORY.bypassUsers || []).includes(m.id) ||
                (CUSTOM_ROLE_CATEGORY.requiredRoles || []).some((roleId) =>
                    m.roles.cache.has(roleId),
                );

            let isAllowed = hasCustomRoleAccess(member);

            if (!isAllowed && existingUserRole) {
                isAllowed = existingUserRole.members.some(hasCustomRoleAccess);

                if (!isAllowed) {
                    await interaction.guild.members.fetch();
                    isAllowed =
                        existingUserRole.members.some(hasCustomRoleAccess);
                }
            }

            if (!isAllowed) {
                return interaction.reply({
                    content: STRINGS.errors.boosterOnly,
                    flags: MessageFlags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }

            const hasEnhancedStyles = interaction.guild.features.includes(
                "ENHANCED_ROLE_COLORS",
            );
            const hasIconsPerk = interaction.guild.premiumTier >= 2;
            const hasExistingIcon = Boolean(
                existingUserRole?.icon || existingUserRole?.unicodeEmoji,
            );
            const showIconField = hasIconsPerk || hasExistingIcon;

            const savedCustomIcon =
                existingUserRole?.icon && !existingUserRole.unicodeEmoji
                    ? await getSavedRoleIcon(existingUserRole.id)
                    : null;

            const modal = buildCustomRoleModal(
                existingUserRole,
                savedCustomIcon,
                { hasEnhancedStyles, hasIconsPerk, showIconField },
            );
            await interaction.showModal(modal);

            let modalSubmit;
            try {
                modalSubmit = await interaction.awaitModalSubmit({
                    filter: (i) =>
                        i.customId === "customRoleModal" &&
                        i.user.id === interaction.user.id,
                    time: 300000,
                });
            } catch {
                return;
            }

            await modalSubmit.deferReply({ flags: MessageFlags.Ephemeral });

            const roleName =
                modalSubmit.fields.getTextInputValue("roleNameInput").trim() ||
                null;
            const pickedPrimary = modalSubmit.fields.getPickedColor(
                "rolePrimaryColor",
                false,
            );
            const pickedSecondary = hasEnhancedStyles
                ? modalSubmit.fields.getPickedColor("roleSecondaryColor", false)
                : null;
            const rawEmoji = showIconField
                ? modalSubmit.fields
                      .getTextInputValue("roleEmojiInput")
                      .trim() || null
                : null;

            if (existingUserRole) {
                await handleEdit(
                    modalSubmit,
                    interaction.guild,
                    member,
                    existingUserRole,
                    roleName,
                    pickedPrimary,
                    pickedSecondary,
                    rawEmoji,
                    savedCustomIcon,
                    showIconField,
                );
            } else {
                await handleCreate(
                    modalSubmit,
                    interaction.guild,
                    member,
                    upperPosition,
                    roleName,
                    pickedPrimary,
                    pickedSecondary,
                    rawEmoji,
                );
            }
        } catch (error) {
            console.error("Error in custom-role command:", error);
            const errorMessage = STRINGS.errors.genericError(error.message);
            try {
                if (interaction.deferred || interaction.replied) {
                    await interaction.followUp({
                        content: errorMessage,
                        flags: MessageFlags.Ephemeral,
                        allowedMentions: { parse: [] },
                    });
                } else {
                    await interaction.reply({
                        content: errorMessage,
                        flags: MessageFlags.Ephemeral,
                        allowedMentions: { parse: [] },
                    });
                }
            } catch (e) {}
        }
    },
};

async function handleCreate(
    replyInteraction,
    guild,
    member,
    upperPosition,
    roleName,
    pickedPrimary,
    pickedSecondary,
    rawEmoji,
) {
    const emojiResolution = await resolveRoleEmoji(
        replyInteraction.client,
        guild,
        rawEmoji,
    );
    if (emojiResolution.error) {
        return replyInteraction.followUp({
            content: emojiResolution.error,
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }

    const { roleIconUrl, unicodeEmoji } = emojiResolution;

    if (rawEmoji && guild.premiumTier < 2) {
        return replyInteraction.followUp({
            content: STRINGS.errors.tierTooLowForIcons,
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }

    let newPrimary = pickedPrimary;
    let newSecondary = pickedSecondary;

    // Creation rule: If only secondary is provided, create a solid color role with that secondary color
    if (!newPrimary && newSecondary) {
        newPrimary = newSecondary;
        newSecondary = null;
    }

    const hasEnhancedStyles = guild.features.includes("ENHANCED_ROLE_COLORS");
    const roleOptions = {
        name: roleName,
        permissions: [],
        position: upperPosition - 1,
        reason: STRINGS.messages.auditReasonCreated(member.user.tag),
    };

    if (newPrimary && newSecondary) {
        if (hasEnhancedStyles) {
            roleOptions.colors = {
                primaryColor: newPrimary,
                secondaryColor: newSecondary,
            };
        } else {
            roleOptions.colors = { primaryColor: newPrimary };
        }
    } else if (newPrimary) {
        roleOptions.colors = { primaryColor: newPrimary };
    }

    const newRole = await guild.roles.create(roleOptions);
    await member.roles.add(newRole.id);

    let replyMsg = STRINGS.messages.roleCreated(newRole.id);
    let emojiStringForLog = null;

    if (roleIconUrl) {
        try {
            await newRole.edit({ icon: roleIconUrl, unicodeEmoji: null });
            await saveRoleIcon(newRole.id, rawEmoji);
            replyMsg += STRINGS.messages.iconCustomSet;
            emojiStringForLog = rawEmoji;
        } catch (error) {
            console.error("Failed to set role icon:", error);
            replyMsg += STRINGS.errors.iconFailed;
        }
    } else if (unicodeEmoji) {
        try {
            await newRole.edit({ icon: null, unicodeEmoji });
            replyMsg += STRINGS.messages.iconUnicodeSet(unicodeEmoji);
            emojiStringForLog = unicodeEmoji;
        } catch (error) {
            console.error("Failed to set unicode emoji:", error);
            replyMsg += STRINGS.errors.iconFailed;
        }
    }

    if (hasEnhancedStyles && newPrimary && newSecondary) {
        replyMsg += STRINGS.messages.gradientApplied;
    } else if (newSecondary && !hasEnhancedStyles) {
        replyMsg += STRINGS.errors.gradientNotSupported;
    }

    await replyInteraction.followUp({
        content: replyMsg,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
    });

    await sendLogMessage(guild, "created", newRole, member, emojiStringForLog);
}

async function handleEdit(
    replyInteraction,
    guild,
    member,
    existingUserRole,
    roleName,
    pickedPrimary,
    pickedSecondary,
    rawEmoji,
    savedCustomIcon = null,
    showIconField = guild.premiumTier >= 2,
) {
    const previousEmoji =
        existingUserRole.unicodeEmoji || savedCustomIcon || null;
    const clearEmoji = showIconField && !rawEmoji && Boolean(previousEmoji);
    const emojiChanged =
        showIconField &&
        !clearEmoji &&
        Boolean(rawEmoji) &&
        rawEmoji !== previousEmoji;
    const emojiInput = emojiChanged ? rawEmoji : null;

    if (emojiInput && guild.premiumTier < 2) {
        return replyInteraction.followUp({
            content: STRINGS.errors.tierTooLowForIcons,
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }

    const emojiResolution = await resolveRoleEmoji(
        replyInteraction.client,
        guild,
        emojiInput,
    );
    if (emojiResolution.error) {
        return replyInteraction.followUp({
            content: emojiResolution.error,
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }

    const { roleIconUrl, unicodeEmoji } = emojiResolution;

    const oldPrimary =
        existingUserRole.colors?.primaryColor ?? existingUserRole.color;
    const oldSecondary = existingUserRole.colors?.secondaryColor ?? null;

    if (
        !roleName &&
        pickedPrimary === null &&
        pickedSecondary === null &&
        !rawEmoji &&
        !oldPrimary &&
        !oldSecondary &&
        !previousEmoji
    ) {
        return replyInteraction.followUp({
            content: STRINGS.errors.noEditFieldsProvided,
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }

    const hasEnhancedStyles = guild.features.includes("ENHANCED_ROLE_COLORS");
    const editOptions = {
        name: roleName || existingUserRole.name,
        reason: STRINGS.messages.auditReasonUpdated(member.user.tag),
    };

    const newPrimary = pickedPrimary;
    const newSecondary = pickedSecondary;

    if (hasEnhancedStyles) {
        if (newPrimary && newSecondary) {
            editOptions.colors = {
                primaryColor: newPrimary,
                secondaryColor: newSecondary,
            };
        } else if (newPrimary) {
            editOptions.colors = { primaryColor: newPrimary };
        } else if (newSecondary) {
            // Triggers if primary was cleared but secondary was kept/provided
            editOptions.colors = { primaryColor: newSecondary };
        } else {
            editOptions.colors = { primaryColor: 0 };
        }
    } else if ((pickedPrimary ?? 0) !== (oldPrimary ?? 0)) {
        // Primary color was edited while gradients are disabled; erases any saved secondary color
        editOptions.colors = { primaryColor: pickedPrimary ?? 0 };
    }

    const updatedRole = await existingUserRole.edit(editOptions);

    let replyMsg = STRINGS.messages.roleUpdated(updatedRole.id);
    let emojiStringForLog = null;

    if (clearEmoji) {
        try {
            await updatedRole.edit({ icon: null, unicodeEmoji: null });
            await deleteRoleIcon(updatedRole.id);
            replyMsg += STRINGS.messages.iconRemoved;
            emojiStringForLog = "removed";
        } catch (error) {
            console.error("Failed to remove role icon:", error);
            replyMsg += STRINGS.errors.iconRemoveFailed;
        }
    } else if (roleIconUrl) {
        try {
            await updatedRole.edit({ icon: roleIconUrl, unicodeEmoji: null });
            await saveRoleIcon(updatedRole.id, emojiInput);
            replyMsg += STRINGS.messages.iconCustomUpdated;
            emojiStringForLog = emojiInput;
        } catch (error) {
            console.error("Failed to set role icon:", error);
            replyMsg += STRINGS.errors.iconFailed;
        }
    } else if (unicodeEmoji) {
        try {
            await updatedRole.edit({ icon: null, unicodeEmoji });
            await deleteRoleIcon(updatedRole.id);
            replyMsg += STRINGS.messages.iconUnicodeUpdated(unicodeEmoji);
            emojiStringForLog = unicodeEmoji;
        } catch (error) {
            console.error("Failed to set unicode emoji:", error);
            replyMsg += STRINGS.errors.iconFailed;
        }
    }

    const secondaryApplied =
        Boolean(newPrimary && newSecondary) && newSecondary !== oldSecondary;

    if (hasEnhancedStyles && secondaryApplied) {
        replyMsg += STRINGS.messages.gradientApplied;
    } else if (secondaryApplied && !hasEnhancedStyles) {
        replyMsg += STRINGS.errors.gradientNotSupported;
    }

    await replyInteraction.followUp({
        content: replyMsg,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
    });

    await sendLogMessage(
        guild,
        "edited",
        updatedRole,
        member,
        emojiStringForLog,
    );
}

async function resolveRoleEmoji(client, guild, rawEmoji) {
    if (!rawEmoji) {
        return {
            roleIconUrl: null,
            unicodeEmoji: null,
            error: null,
        };
    }

    // Ensure global application emojis are synced/loaded
    await syncApplicationEmojis(client);

    // 1. Custom emoji pattern: <:name:id>, <a:name:id>, or raw emoji ID
    const customEmojiMatch =
        rawEmoji.match(/<a?:.+:(\d+)>/) || rawEmoji.match(/^(\d{17,20})$/);
    if (customEmojiMatch) {
        const emojiId = customEmojiMatch[1];
        let emoji =
            guild.emojis.cache.get(emojiId) ||
            client.application?.emojis?.cache?.get(emojiId);
        if (!emoji) {
            try {
                emoji = await guild.emojis.fetch(emojiId);
            } catch (e) {}
        }

        if (emoji) {
            return {
                roleIconUrl: emoji.imageURL({ extension: "png" }),
                unicodeEmoji: null,
                error: null,
            };
        }

        // Emojis from other servers or non-existent are rejected
        return {
            roleIconUrl: null,
            unicodeEmoji: null,
            error: STRINGS.errors.customEmojiNotFound,
        };
    }

    // 2. Coloned or plain name check for server or global application emoji
    const cleanName = rawEmoji.replace(/^:|:$/g, "").trim().toLowerCase();
    const isColoned = rawEmoji.startsWith(":") && rawEmoji.endsWith(":");
    if (cleanName) {
        const emoji =
            guild.emojis.cache.find(
                (e) => e.name?.toLowerCase() === cleanName,
            ) ||
            client.application?.emojis?.cache?.find(
                (e) => e.name?.toLowerCase() === cleanName,
            );
        if (emoji) {
            return {
                roleIconUrl: emoji.imageURL({ extension: "png" }),
                unicodeEmoji: null,
                error: null,
            };
        }

        // If explicitly formatted with colons like :name: but not found, reject
        if (isColoned) {
            return {
                roleIconUrl: null,
                unicodeEmoji: null,
                error: STRINGS.errors.customEmojiNotFound,
            };
        }
    }

    // 3. Fallback to standard Unicode emoji
    return {
        roleIconUrl: null,
        unicodeEmoji: rawEmoji,
        error: null,
    };
}

async function findUserCustomRole(interaction) {
    const [roles, member] = await Promise.all([
        interaction.guild.roles.fetch(),
        interaction.guild.members.fetch({
            user: interaction.user.id,
            force: true,
        }),
    ]);

    const boundaryOneRole = roles.get(CUSTOM_ROLE_CATEGORY.minId);
    const boundaryTwoRole = roles.get(CUSTOM_ROLE_CATEGORY.maxId);

    if (!boundaryOneRole || !boundaryTwoRole) {
        throw new Error("Custom role boundaries are not configured correctly.");
    }

    const lowerPosition = Math.min(
        boundaryOneRole.position,
        boundaryTwoRole.position,
    );
    const upperPosition = Math.max(
        boundaryOneRole.position,
        boundaryTwoRole.position,
    );

    const customRolesInCategory = roles.filter(
        (role) =>
            role.position > lowerPosition && role.position < upperPosition,
    );

    const existingUserRole =
        member.roles.cache.find((role) => customRolesInCategory.has(role.id)) ||
        customRolesInCategory.find((role) => role.members.has(member.id)) ||
        null;

    return { existingUserRole, upperPosition, member };
}

async function sendLogMessage(guild, action, role, member, emojiString) {
    try {
        const logChannel = await guild.channels.fetch(LOG_CHANNEL_ID);
        if (!logChannel || !logChannel.isTextBased()) return;

        const logMessage = STRINGS.messages.logMessage(
            member.toString(),
            action,
            role.toString(),
            emojiString,
        );
        await logChannel.send(logMessage);
    } catch (error) {
        console.error("Failed to send log message:", error);
    }
}
