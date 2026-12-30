import type { Ctx } from '../../core/ctx.ts';
import { familyRoutes, MemberParam, userRoutes, type App } from '../../core/http.ts';
import { Nothing } from '../../core/shapes.ts';
import { changeMember, rename } from './change.ts';
import { emergencyContactsOf, setCloseContacts, setEmergencyContacts } from './contacts.ts';
import { deleteFamily, leave, remove } from './leaving.ts';
import { createFamily, nameFrom } from './membership.ts';
import { handOver } from './roles.ts';
import { CloseContacts, EmergencyContacts, FamilyEdit, MemberEdit, NewFamily, NewOwner } from './shapes.ts';
import { familyState, FamilyState, memberView, MemberView } from './state.ts';

export async function routes(app: App, ctx: Ctx): Promise<void> {
  await userRoutes(app, ctx, (routes) => {
    routes.post(
      '/families',
      { schema: { body: NewFamily, response: { 200: FamilyState } } },
      async ({ user, body }) => {
        const owner = { userId: user.id, displayName: nameFrom(user.displayName) };
        return familyState(ctx, await createFamily(ctx, body, owner));
      },
    );
  });

  await familyRoutes(app, ctx, (routes) => {
    routes.get('/', { schema: { response: { 200: FamilyState } } }, ({ me }) => familyState(ctx, me));

    routes.patch(
      '/',
      { schema: { body: FamilyEdit, response: { 200: FamilyState } } },
      async ({ me, body }) => {
        await rename(ctx, me, body.name);
        return familyState(ctx, me);
      },
    );

    routes.delete('/', { schema: { response: { 204: Nothing } } }, ({ me }) => deleteFamily(ctx, me));

    routes.post('/leave', { schema: { response: { 204: Nothing } } }, ({ me }) => leave(ctx, me));

    routes.post(
      '/owner',
      { schema: { body: NewOwner, response: { 200: FamilyState } } },
      async ({ me, body }) => {
        await handOver(ctx, me, body.memberId);
        return familyState(ctx, me);
      },
    );

    routes.patch(
      '/members/:mid',
      { schema: { params: MemberParam, body: MemberEdit, response: { 200: MemberView } } },
      async ({ me, params, body }) => {
        await changeMember(ctx, me, params.mid, body);
        return memberView(ctx, me, params.mid);
      },
    );

    routes.delete(
      '/members/:mid',
      { schema: { params: MemberParam, response: { 204: Nothing } } },
      ({ me, params }) => remove(ctx, me, params.mid),
    );

    routes.put(
      '/members/:mid/close-contacts',
      { schema: { params: MemberParam, body: CloseContacts, response: { 200: MemberView } } },
      async ({ me, params, body }) => {
        await setCloseContacts(ctx, me, params.mid, body.memberIds);
        return memberView(ctx, me, params.mid);
      },
    );

    routes.get(
      '/members/:mid/emergency-contacts',
      { schema: { params: MemberParam, response: { 200: EmergencyContacts } } },
      async ({ me, user, params }) => ({
        items: await emergencyContactsOf(ctx, me, params.mid, user.deviceId),
      }),
    );

    routes.put(
      '/members/:mid/emergency-contacts',
      { schema: { params: MemberParam, body: EmergencyContacts, response: { 200: EmergencyContacts } } },
      async ({ me, user, params, body }) => {
        await setEmergencyContacts(ctx, me, params.mid, user.deviceId, body.items);
        return { items: await emergencyContactsOf(ctx, me, params.mid, user.deviceId) };
      },
    );
  });
}
