const {
    SlashCommandBuilder,
    MessageFlags,
    ModalBuilder,
    LabelBuilder,
    TextInputBuilder,
    TextInputStyle,
    ColorPickerBuilder,
} = require("discord.js");
const { syncApplicationEmojis } = require("../../utils/emojiResolver");

const BOOSTER_ROLE_ID = "855954434935619584";
// const BOOSTER_ROLE_ID = "1427145532874166272"; used for testing

const BOUNDARY_ONE_ID = "1424000379712045237";
const BOUNDARY_TWO_ID = "1424016949288898731";

const LOG_CHANNEL_ID = "1207983772398526504";

const STRINGS = {
    command: {
        name: "custom-role",
        description:
            "Booster command to create or edit a personal custom role.",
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
            description: "Any server or global emoji. Leave empty for no icon.",
            placeholder: "",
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

function buildCustomRoleModal(existingUserRole) {
    const isEditing = Boolean(existingUserRole);

    const modal = new ModalBuilder()
        .setCustomId("customRoleModal")
        .setTitle(
            isEditing ? STRINGS.modals.editTitle : STRINGS.modals.createTitle,
        );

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
        .setDescription(STRINGS.modals.name.description)
        .setTextInputComponent(nameInput);

    const primaryPicker = new ColorPickerBuilder()
        .setCustomId("rolePrimaryColor")
        .setRequired(false);

    const secondaryPicker = new ColorPickerBuilder()
        .setCustomId("roleSecondaryColor")
        .setRequired(false);

    if (isEditing) {
        const oldPrimary =
            existingUserRole.colors?.primaryColor ?? existingUserRole.color;
        const oldSecondary = existingUserRole.colors?.secondaryColor ?? null;

        if (oldPrimary > 0) {
            primaryPicker.setDefaultColor(oldPrimary);
        }
        if (oldSecondary > 0) {
            secondaryPicker.setDefaultColor(oldSecondary);
        }
    }

    const primaryLabel = new LabelBuilder()
        .setLabel(STRINGS.modals.primaryColor.label)
        .setDescription(STRINGS.modals.primaryColor.description)
        .setColorPickerComponent(primaryPicker);

    const secondaryLabel = new LabelBuilder()
        .setLabel(STRINGS.modals.secondaryColor.label)
        .setDescription(STRINGS.modals.secondaryColor.description)
        .setColorPickerComponent(secondaryPicker);

    const emojiInput = new TextInputBuilder()
        .setCustomId("roleEmojiInput")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder(STRINGS.modals.emoji.placeholder)
        .setRequired(false)
        .setMaxLength(100);

    if (isEditing && existingUserRole.unicodeEmoji) {
        emojiInput.setValue(existingUserRole.unicodeEmoji);
    }

    const emojiLabel = new LabelBuilder()
        .setLabel(STRINGS.modals.emoji.label)
        .setDescription(STRINGS.modals.emoji.description)
        .setTextInputComponent(emojiInput);

    modal.addLabelComponents(
        nameLabel,
        primaryLabel,
        secondaryLabel,
        emojiLabel,
    );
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

            let isAllowed = member.roles.cache.has(BOOSTER_ROLE_ID);

            if (!isAllowed && existingUserRole) {
                isAllowed = existingUserRole.members.some((m) =>
                    m.roles.cache.has(BOOSTER_ROLE_ID),
                );

                if (!isAllowed) {
                    await interaction.guild.members.fetch();
                    isAllowed = existingUserRole.members.some((m) =>
                        m.roles.cache.has(BOOSTER_ROLE_ID),
                    );
                }
            }

            if (!isAllowed) {
                return interaction.reply({
                    content: STRINGS.errors.boosterOnly,
                    flags: MessageFlags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }

            const modal = buildCustomRoleModal(existingUserRole);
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
            const pickedSecondary = modalSubmit.fields.getPickedColor(
                "roleSecondaryColor",
                false,
            );
            const rawEmoji =
                modalSubmit.fields.getTextInputValue("roleEmojiInput").trim() ||
                null;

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

    const { clearEmoji, roleIconUrl, unicodeEmoji } = emojiResolution;

    if (rawEmoji && !clearEmoji && guild.premiumTier < 2) {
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
) {
    const emojiClearedExplicitly = Boolean(
        rawEmoji && ["none", "null", "false"].includes(rawEmoji.toLowerCase()),
    );
    const unicodeCleared = !rawEmoji && Boolean(existingUserRole.unicodeEmoji);
    const clearEmoji = emojiClearedExplicitly || unicodeCleared;
    const emojiChanged =
        !clearEmoji &&
        Boolean(rawEmoji) &&
        rawEmoji !== existingUserRole.unicodeEmoji;
    const emojiInput = emojiChanged ? rawEmoji : null;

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

    if (emojiInput && guild.premiumTier < 2) {
        return replyInteraction.followUp({
            content: STRINGS.errors.tierTooLowForIcons,
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }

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
        !existingUserRole.unicodeEmoji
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

    if (newPrimary && newSecondary) {
        if (hasEnhancedStyles) {
            editOptions.colors = {
                primaryColor: newPrimary,
                secondaryColor: newSecondary,
            };
        } else {
            editOptions.colors = { primaryColor: newPrimary };
        }
    } else if (newPrimary) {
        editOptions.colors = { primaryColor: newPrimary };
    } else if (newSecondary) {
        // Triggers if primary was cleared but secondary was kept/provided
        editOptions.colors = { primaryColor: newSecondary };
    } else {
        editOptions.colors = { primaryColor: 0 };
    }

    const updatedRole = await existingUserRole.edit(editOptions);

    let replyMsg = STRINGS.messages.roleUpdated(updatedRole.id);
    let emojiStringForLog = null;

    if (clearEmoji) {
        try {
            await updatedRole.edit({ icon: null, unicodeEmoji: null });
            replyMsg += STRINGS.messages.iconRemoved;
            emojiStringForLog = "removed";
        } catch (error) {
            console.error("Failed to remove role icon:", error);
            replyMsg += STRINGS.errors.iconRemoveFailed;
        }
    } else if (roleIconUrl) {
        try {
            await updatedRole.edit({ icon: roleIconUrl, unicodeEmoji: null });
            replyMsg += STRINGS.messages.iconCustomUpdated;
            emojiStringForLog = emojiInput;
        } catch (error) {
            console.error("Failed to set role icon:", error);
            replyMsg += STRINGS.errors.iconFailed;
        }
    } else if (unicodeEmoji) {
        try {
            await updatedRole.edit({ icon: null, unicodeEmoji });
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
            clearEmoji: false,
            roleIconUrl: null,
            unicodeEmoji: null,
            error: null,
        };
    }

    if (["none", "null", "false"].includes(rawEmoji.toLowerCase())) {
        return {
            clearEmoji: true,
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
    const [boundaryOneRole, boundaryTwoRole] = await Promise.all([
        interaction.guild.roles.fetch(BOUNDARY_ONE_ID),
        interaction.guild.roles.fetch(BOUNDARY_TWO_ID),
        interaction.guild.roles.fetch(),
    ]);

    if (!boundaryOneRole || !boundaryTwoRole) {
        throw new Error("Custom role boundaries are not configured correctly.");
    }

    const member = await interaction.guild.members.fetch(interaction.user.id);

    const lowerPosition = Math.min(
        boundaryOneRole.position,
        boundaryTwoRole.position,
    );
    const upperPosition = Math.max(
        boundaryOneRole.position,
        boundaryTwoRole.position,
    );

    const customRolesInCategory = interaction.guild.roles.cache.filter(
        (role) =>
            role.position > lowerPosition && role.position < upperPosition,
    );

    const existingUserRole =
        member.roles.cache.find((role) => customRolesInCategory.has(role.id)) ||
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
