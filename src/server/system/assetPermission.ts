// Only for SQL using assets AS a. Owner, pet and file checks stay mandatory at each caller.
// A purchased artwork is a separate entitlement from its source photo.
export const permittedAsset = `(not a.deleted and (a.expires_at is null or a.expires_at>now())
  and (a.kind='art' or (a.kind='photo' and exists (
    select 1 from pp_consents permission where permission.ref=a.id and permission.user_id=a.user_id
      and permission.purpose='private-storage' and permission.revoked is null
      and (permission.expiry is null or permission.expiry>now())
  ))))`;
