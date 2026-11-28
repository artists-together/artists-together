import { ActivityType } from "discord.js"
import type { Activity, GuildMember, Presence } from "discord.js"
import { client, getGuild } from "../lib/client.ts"
import { ROLE } from "../lib/constants.ts"

function describeMember(member: GuildMember) {
  return `${member.user.username} (${member.user.id})`
}

function describeActivity(activity: Activity) {
  return JSON.stringify({
    name: activity.name,
    state: activity.state ?? null,
    url: activity.url ?? null,
  })
}

function getStreamingActivities(presence: Presence | null) {
  return (
    presence?.activities.filter(
      (activity) => activity.type === ActivityType.Streaming,
    ) ?? []
  )
}

function describeStreaming(presence: Presence | null) {
  const activities = getStreamingActivities(presence)
  if (activities.length === 0) return "none"
  return activities.map(describeActivity).join(", ")
}

function isValidStreamingActivity(activity: Activity) {
  if (activity.type !== ActivityType.Streaming) return false
  switch (activity.state) {
    case "Software and Game Development":
    case "Art":
    case "Food & Drink":
    case "Makers & Crafting":
    case "DJs":
    case "Music":
    case "Miniatures & Models":
    case "Writing & Reading":
    case "Co-working & Studying":
    case "Lego & Brickbuilding":
    case "Beauty and Body Art":
      return true
    default:
      return false
  }
}

function findValidStreamingActivity(presence: Presence | null) {
  return getStreamingActivities(presence).find(isValidStreamingActivity)
}

/**
 * Sets the live role to verified users who are streaming
 * in art-related categories.
 */
client.on("clientReady", async () => {
  const guild = await getGuild()

  console.log(
    `[live-users] ready scan start cachedMembers=${guild.members.cache.size}`,
  )

  let scanned = 0
  let withPresence = 0
  let streaming = 0

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue
    scanned += 1
    if (member.presence) withPresence += 1

    const hasArtistRole = member.roles.cache.has(ROLE.VERIFIED)
    const hasLiveRole = member.roles.cache.has(ROLE.LIVE_NOW)
    const activity = findValidStreamingActivity(member.presence)
    const streamingActivities = getStreamingActivities(member.presence)

    if (streamingActivities.length > 0) {
      streaming += 1
      console.log(
        `[live-users] ready streaming ${describeMember(member)} presence=${member.presence?.status ?? "none"} verified=${hasArtistRole} live=${hasLiveRole} valid=${Boolean(activity?.url)} activities=[${streamingActivities.map(describeActivity).join(", ")}]`,
      )
    }

    if (hasLiveRole && !hasArtistRole) {
      console.log(
        `[live-users] removing live role - verified role removed while streaming ${describeMember(member)}`,
      )
      try {
        await member.roles.remove(ROLE.LIVE_NOW)
      } catch (error) {
        console.error(
          `[live-users] failed to remove live role ${describeMember(member)}`,
          error,
        )
      }
      continue
    }

    if (hasLiveRole && !activity) {
      console.log(
        `[live-users] removing live role - user stopped streaming ${describeMember(member)}`,
      )
      try {
        await member.roles.remove(ROLE.LIVE_NOW)
      } catch (error) {
        console.error(
          `[live-users] failed to remove live role ${describeMember(member)}`,
          error,
        )
      }
      continue
    }

    if (activity?.url && hasArtistRole && !hasLiveRole) {
      console.log(
        `[live-users] adding live role - user started streaming ${describeMember(member)} url=${activity.url}`,
      )
      try {
        await member.roles.add(ROLE.LIVE_NOW)
      } catch (error) {
        console.error(
          `[live-users] failed to add live role ${describeMember(member)}`,
          error,
        )
      }
      continue
    }

    if (activity && !activity.url) {
      console.log(
        `[live-users] skipping live role - streaming activity missing url ${describeMember(member)} activity=${describeActivity(activity)}`,
      )
    }
  }

  console.log(
    `[live-users] ready scan complete scanned=${scanned} withPresence=${withPresence} streaming=${streaming}`,
  )
})

/**
 * Updates the live role to verified users who are streaming
 * in art-related categories.
 */
client.on("presenceUpdate", async (presenceOld, presenceNew) => {
  if (!presenceNew.user) return
  if (!presenceNew.member) return

  const member = presenceNew.member
  const activityOld = findValidStreamingActivity(presenceOld)
  const activityNew = findValidStreamingActivity(presenceNew)
  const streamingOld = getStreamingActivities(presenceOld)
  const streamingNew = getStreamingActivities(presenceNew)
  const hasArtistRole = member.roles.cache.has(ROLE.VERIFIED)
  const hasLiveNowRole = member.roles.cache.has(ROLE.LIVE_NOW)

  if (streamingOld.length > 0 || streamingNew.length > 0) {
    console.log(
      `[live-users] presence update ${describeMember(member)} status=${presenceOld?.status ?? "none"}->${presenceNew.status} verified=${hasArtistRole} live=${hasLiveNowRole} validOld=${Boolean(activityOld?.url)} validNew=${Boolean(activityNew?.url)} old=[${describeStreaming(presenceOld)}] new=[${describeStreaming(presenceNew)}]`,
    )
  }

  if (!hasArtistRole) {
    if (activityNew?.url) {
      console.log(
        `[live-users] skipping live role - streaming but missing verified role ${describeMember(member)}`,
      )
    }
    return
  }

  if (streamingNew.length > 0 && !activityNew) {
    console.log(
      `[live-users] no valid streaming activity ${describeMember(member)} - category not allowed activities=[${describeStreaming(presenceNew)}]`,
    )
  }

  if (
    activityOld?.url &&
    activityNew?.url &&
    activityOld.url === activityNew.url &&
    hasLiveNowRole
  ) {
    return console.log(
      `[live-users] no action needed - same streaming URL already active ${describeMember(member)} url=${activityNew.url}`,
    )
  }

  if (hasLiveNowRole && activityNew?.url) {
    return console.log(
      `[live-users] no action needed - live role already present ${describeMember(member)} url=${activityNew.url}`,
    )
  }

  if (hasLiveNowRole && !activityNew?.url) {
    console.log(
      `[live-users] removing live role - user stopped streaming ${describeMember(member)}`,
    )
    try {
      await member.roles.remove(ROLE.LIVE_NOW)
    } catch (error) {
      console.error(
        `[live-users] failed to remove live role ${describeMember(member)}`,
        error,
      )
    }
    return
  }

  if (!hasLiveNowRole && activityNew?.url) {
    console.log(
      `[live-users] adding live role - user started streaming ${describeMember(member)} url=${activityNew.url}`,
    )
    try {
      await member.roles.add(ROLE.LIVE_NOW)
    } catch (error) {
      console.error(
        `[live-users] failed to add live role ${describeMember(member)}`,
        error,
      )
    }
    return
  }

  if (!hasLiveNowRole && activityNew && !activityNew.url) {
    console.log(
      `[live-users] skipping live role - streaming activity missing url ${describeMember(member)} activity=${describeActivity(activityNew)}`,
    )
  }
})
